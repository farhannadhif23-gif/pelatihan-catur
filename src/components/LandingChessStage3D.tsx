"use client";

import { useEffect, useRef } from "react";
import { mountChessStage3D, type ChessStageController, type FocusKey, type LightingKey } from "@/lib/landing-3d-engine";

interface LandingChessStage3DProps {
  focus: FocusKey;
  lighting: LightingKey;
  spinNonce: number;
  highlightPulse: boolean;
  preview: number;
  onAvailable: (available: boolean) => void;
}

export function LandingChessStage3D(props: LandingChessStage3DProps) {
  const { focus, lighting, spinNonce, highlightPulse, preview, onAvailable } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controller = useRef<ChessStageController | null>(null);
  const latest = useRef(props);

  useEffect(() => { latest.current = props; }, [props]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stop = () => {
      controller.current?.dispose();
      controller.current = null;
    };
    const mount = () => {
      const stage = mountChessStage3D(canvas);
      controller.current = stage;
      stage?.setFocus(latest.current.focus);
      stage?.setLighting(latest.current.lighting);
      stage?.setHighlightPulse(latest.current.highlightPulse);
      onAvailable(!!stage);
    };
    const lost = (event: Event) => {
      event.preventDefault();
      stop();
      onAvailable(false);
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", mount);
    mount();
    return () => {
      stop();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", mount);
    };
  }, [onAvailable]);

  useEffect(() => { controller.current?.setFocus(focus); }, [focus, preview]);
  useEffect(() => { controller.current?.setLighting(lighting); }, [lighting]);
  useEffect(() => { if (spinNonce) controller.current?.spinBoard(); }, [spinNonce]);
  useEffect(() => { controller.current?.setHighlightPulse(highlightPulse); }, [highlightPulse]);

  return <div className="wf-stage" aria-hidden="true"><canvas ref={canvasRef} /></div>;
}
