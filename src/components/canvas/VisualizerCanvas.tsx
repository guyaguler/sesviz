import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { Renderer } from '../../rendering/Renderer'
import type { VizName } from '../../visualizers/index'
import type { AudioEngine } from '../../audio/AudioEngine'
import type { FeatureExtractor } from '../../audio/FeatureExtractor'
import type { AudioFrame } from '../../audio/types'
import type { VisualizerParams } from '../../visualizers/BaseVisualizer'

interface Props {
  engine: AudioEngine
  extractor: FeatureExtractor
  activeVizList: VizName[]
  overlayText: string
  getParams: () => VisualizerParams
}

export interface VisualizerCanvasHandle {
  getCanvas: () => HTMLCanvasElement | null
  getLastFrame: () => AudioFrame | null
}

export const VisualizerCanvas = forwardRef<VisualizerCanvasHandle, Props>(
  function VisualizerCanvas({ engine, extractor, activeVizList, overlayText, getParams }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const boxRef = useRef<HTMLDivElement>(null)
    const rendererRef = useRef<Renderer | null>(null)

    useImperativeHandle(ref, () => ({
      getCanvas: () => canvasRef.current,
      getLastFrame: () => rendererRef.current?.lastFrame ?? null,
    }))

    // Initialise renderer once per engine / extractor
    useEffect(() => {
      const canvas = canvasRef.current
      const box = boxRef.current
      if (!canvas || !box) return

      const renderer = new Renderer(canvas)
      renderer.setVisualizers(activeVizList)
      renderer.setOverlayText(overlayText)
      extractor.reset()
      renderer.start(() => extractor.frameAt(engine.visualTime), getParams)
      rendererRef.current = renderer

      const ro = new ResizeObserver((entries) => {
        const entry = entries[0]
        if (entry) renderer.resize(entry.contentRect.width, entry.contentRect.height)
      })
      ro.observe(box)

      return () => {
        ro.disconnect()
        renderer.dispose()
        rendererRef.current = null
      }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [engine, extractor])

    // Sync active visualizer set — diffs inside renderer so unchanged vizs are preserved
    useEffect(() => {
      rendererRef.current?.setVisualizers(activeVizList)
    }, [activeVizList])

    useEffect(() => {
      rendererRef.current?.setOverlayText(overlayText)
    }, [overlayText])

    // Fixed 16:9 frame so the preview matches the exported video exactly
    return (
      <div className="w-full h-full flex items-center justify-center bg-black" style={{ containerType: 'size' }}>
        <div ref={boxRef} style={{ width: 'min(100cqw, 100cqh * 16 / 9)', aspectRatio: '16 / 9' }}>
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>
      </div>
    )
  }
)
