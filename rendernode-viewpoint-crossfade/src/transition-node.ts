import { subclass } from "@arcgis/core/core/accessorSupport/decorators.js";
import type SceneView from "@arcgis/core/views/SceneView.js";
import type ManagedColorAttachment from "@arcgis/core/views/3d/webgl/ManagedColorAttachment.js";
import type ManagedDepthAttachment from "@arcgis/core/views/3d/webgl/ManagedDepthAttachment.js";
import type ManagedFBO from "@arcgis/core/views/3d/webgl/ManagedFBO.js";
import RenderNode from "@arcgis/core/views/3d/webgl/RenderNode.js";
import { GpuEffect } from "./gpu-effects.ts";
import type { HeldEffect } from "./jump.ts";
import type { AnimatedEffect } from "./presets.ts";

function color(buffer: ManagedFBO, gl: WebGL2RenderingContext) {
  // The documented getTexture().glName handle is omitted from the SDK's FBOTexture declaration.
  const texture = buffer.getTexture(gl.COLOR_ATTACHMENT0) as { glName?: WebGLTexture } | null | undefined;
  if (!texture?.glName) throw new Error("Scene color texture is unavailable.");
  return texture.glName;
}

@subclass("example.ViewpointTransition")
export class ViewpointTransition extends RenderNode implements HeldEffect {
  private readonly capture = Promise.withResolvers<void>();
  private readonly completion = Promise.withResolvers<void>();
  private readonly live = Promise.withResolvers<void>();
  private outgoing?: ManagedFBO;
  private gpu?: GpuEffect;
  private canvas?: HTMLCanvasElement | OffscreenCanvas;
  private size?: readonly [number, number];
  private playing = false;
  private drewMidpoint = false;
  private stopping = false;
  private controlledDestroy = false;
  private started?: number;
  private closing?: Promise<void>;

  constructor(
    view: SceneView, private readonly effect: AnimatedEffect, private readonly durationMs: number,
    private readonly interrupt: (message: string, redraw: boolean) => void,
  ) {
    super({ view, consumes: { required: ["final-color"] }, produces: "final-color" });
    void this.capture.promise.catch(() => {});
    void this.completion.promise.catch(() => {});
    this.requestRender();
  }

  get captured() { return this.capture.promise; }

  play() {
    if (!this.stopping) {
      this.playing = true;
      this.requestRender();
    }
    return this.completion.promise;
  }

  private onLost = () => this.interrupt("WebGL context was lost.", false);

  protected override render(inputs: ManagedFBO[]) {
    const input = inputs.find(({ name }) => name === "final-color");
    if (!input) return;
    if (this.stopping) {
      this.live.resolve();
      return input;
    }

    const gl = this.gl;
    let output: ManagedFBO | undefined;
    try {
      if (gl.isContextLost()) {
        this.onLost();
        return input;
      }
      const [, , width, height] = this.camera.viewport;
      this.resetWebGLState();
      if (!this.outgoing) {
        this.canvas = gl.canvas;
        this.canvas.addEventListener("webglcontextlost", this.onLost);
        this.size = [width, height];
        color(input, gl);
        this.gpu = new GpuEffect(gl, this.effect, this.size);
        // Keep one reference across frames; the SDK already owns this frame's input.
        input.retain();
        this.outgoing = input;
        this.capture.resolve();
        return input;
      }
      if (this.size?.[0] !== width || this.size[1] !== height) {
        this.interrupt("Scene size changed.", true);
        this.stopping = true;
        this.live.resolve();
        return input;
      }
      if (!this.playing) {
        // Each separate return transfers one reference to the render graph.
        if (input !== this.outgoing) this.outgoing.retain();
        return this.outgoing;
      }

      const now = performance.now();
      this.started ??= now;
      const elapsed = now - this.started;
      const duration = this.durationMs;
      if (elapsed >= duration && this.drewMidpoint) {
        this.completion.resolve();
        this.live.resolve();
        this.stopping = true;
        return input;
      }
      // Return the exact held input at time zero instead of a shader's approximation.
      if (elapsed === 0) {
        this.requestRender();
        if (input !== this.outgoing) this.outgoing.retain();
        return this.outgoing;
      }

      const linear = elapsed / duration;
      // If the render clock skipped the middle, draw it once before completing.
      const progress = !this.drewMidpoint && linear > 0.75 ? 0.5 : linear;
      const from = color(this.outgoing, gl);
      const to = color(input, gl);
      this.gpu!.draw(this.size, from, to, progress, progress * duration / 1000, () => {
        output = this.acquireOutputFramebuffer();
        const depth = input.getAttachment(gl.DEPTH_STENCIL_ATTACHMENT) as ManagedDepthAttachment | null | undefined;
        const emissive = input.getAttachment(gl.COLOR_ATTACHMENT1) as ManagedColorAttachment | null | undefined;
        if (depth) output.attachDepth(depth);
        if (emissive) output.attachColor(emissive, gl.COLOR_ATTACHMENT1);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          throw new Error("Transition output framebuffer is incomplete.");
        }
      });
      this.drewMidpoint ||= progress >= 0.25 && progress <= 0.75;
      this.requestRender();
      return output;
    } catch (error) {
      output?.release();
      this.capture.reject(error);
      this.completion.reject(error);
      this.live.resolve();
      this.stopping = true;
      return input;
    } finally {
      if (!gl.isContextLost()) this.resetWebGLState();
    }
  }

  close(redraw: boolean) {
    return this.closing ??= this.finish(redraw);
  }

  private async finish(redraw: boolean) {
    if (this.destroyed) return;
    this.stopping = true;
    this.capture.reject(new Error("GPU capture ended."));
    this.completion.reject(new Error("GPU playback ended."));
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      if (redraw && this.outgoing) {
        this.requestRender();
        await Promise.race([this.live.promise, new Promise<void>((resolve) => { timeout = setTimeout(resolve, 300); })]);
      }
    } finally {
      clearTimeout(timeout);
      if (!this.destroyed) {
        this.controlledDestroy = true;
        this.destroy();
      }
    }
  }

  override destroy() {
    this.stopping = true;
    const message = "The SceneView renderer was destroyed.";
    if (!this.controlledDestroy) this.interrupt(message, false);
    this.capture.reject(new Error(message));
    this.completion.reject(new Error(message));
    this.live.resolve();
    this.canvas?.removeEventListener("webglcontextlost", this.onLost);
    this.outgoing?.release();
    this.outgoing = undefined;
    this.gpu?.dispose();
    this.gpu = undefined;
    // @subclass invokes RenderNode and Accessor destroy hooks after this one.
  }
}
