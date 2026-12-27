"use client";

import { useEffect, useRef, useState } from "react";
import { shouldDeferLanding3d } from "@/lib/landing-perf";
import { mountChessStage3D, type ChessStageController, type FocusKey, type LightingKey } from "@/lib/landing-3d-engine";

interface LandingChessStage3DProps {
  focus: FocusKey;
  lighting: LightingKey;
  spinNonce: number;
  highlightPulse: boolean;
  preview: number;
  onAvailable: (available: boolean) => void;
}

function connectionSaveData(): boolean {
  if (typeof navigator === "undefined") return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(connection?.saveData);
}

export function LandingChessStage3D(props: LandingChessStage3DProps) {
  const { focus, lighting, spinNonce, highlightPulse, preview, onAvailable } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const controller = useRef<ChessStageController | null>(null);
  const latest = useRef(props);
  const [stageNearViewport, setStageNearViewport] = useState(false);
  const saveData = connectionSaveData();
  const defer = shouldDeferLanding3d({ saveData, stageNearViewport });

  useEffect(() => { latest.current = props; }, [props]);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setStageNearViewport(true);
      },
      { rootMargin: saveData ? "0px" : "240px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [saveData]);

  useEffect(() => {
    if (defer) {
      onAvailable(false);
      return;
    }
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
  }, [defer, onAvailable]);

  useEffect(() => { controller.current?.setFocus(focus); }, [focus, preview]);
  useEffect(() => { controller.current?.setLighting(lighting); }, [lighting]);
  useEffect(() => { if (spinNonce) controller.current?.spinBoard(); }, [spinNonce]);
  useEffect(() => { controller.current?.setHighlightPulse(highlightPulse); }, [highlightPulse]);

  return (
    <div ref={stageRef} className="wf-stage" aria-hidden="true">
      {!defer && <canvas ref={canvasRef} />}
    </div>
  );
}
