import * as THREE from 'three'

// Caption bar: every line of the overlay text joined on one line at the bottom
// of the frame, separated by "|". Drawn in screen space (its own scene and
// orthographic camera) after the glow pass, so it never zooms, shakes or blooms,
// and the texture matches the output resolution so it stays crisp at 4K.

const FONT_FAMILY = '"Inter", "Helvetica Neue", Arial, sans-serif'
const FONT_WEIGHT = 500
const SIZE = 0.024          // font size as a fraction of frame height
const BOTTOM = 0.05         // gap below the pill, fraction of frame height
const SEP = '|'

export class TextOverlay {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private canvas = document.createElement('canvas')
  private ctx = this.canvas.getContext('2d')!
  private texture = new THREE.CanvasTexture(this.canvas)
  private mesh: THREE.Mesh
  private text = ''
  private width = 1920
  private height = 1080
  private pending: Promise<void> = Promise.resolve()

  constructor() {
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.minFilter = THREE.LinearFilter
    this.texture.generateMipmaps = false
    const mat = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false })
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat)
    this.scene.add(this.mesh)
  }

  get visible(): boolean {
    return this.text.trim() !== ''
  }

  setText(text: string): Promise<void> {
    if (text === this.text) return this.pending
    this.text = text
    this.pending = this.draw()
    return this.pending
  }

  /** Drawing-buffer size in pixels. */
  setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height))
    if (w === this.width && h === this.height) return
    this.width = w
    this.height = h
    // Free the GPU copy so it is re-allocated at the new size on next upload
    this.texture.dispose()
    this.pending = this.draw()
  }

  private async draw(): Promise<void> {
    const fontPx = Math.round(this.height * SIZE)
    const font = `${FONT_WEIGHT} ${fontPx}px ${FONT_FAMILY}`
    try { await document.fonts.load(font) } catch { /* fall back to system sans */ }

    const { canvas, ctx } = this
    canvas.width = this.width
    canvas.height = this.height
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const parts = this.text.split('\n').map((l) => l.trim()).filter(Boolean)
    if (parts.length > 0) {
      ctx.font = font
      ctx.textBaseline = 'middle'
      // Canvas letterSpacing is supported in Chromium and Safari 17+; ignored elsewhere
      ;(ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(fontPx * 0.06).toFixed(1)}px`

      const gap = fontPx * 0.95                      // space either side of each "|"
      const sepW = ctx.measureText(SEP).width
      const widths = parts.map((p) => ctx.measureText(p).width)
      const textW = widths.reduce((a, b) => a + b, 0) + (parts.length - 1) * (sepW + gap * 2)

      // Frosted pill behind the line
      const padX = fontPx * 1.25, padY = fontPx * 0.75
      const pillW = Math.min(canvas.width * 0.94, textW + padX * 2)
      const pillH = fontPx + padY * 2
      const cx = canvas.width / 2
      const cy = canvas.height * (1 - BOTTOM) - pillH / 2
      const x0 = cx - pillW / 2
      ctx.fillStyle = 'rgba(8, 8, 12, 0.5)'
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)'
      ctx.lineWidth = Math.max(1, this.height / 1080)
      ctx.beginPath()
      ctx.roundRect(x0, cy - pillH / 2, pillW, pillH, pillH / 2)
      ctx.fill()
      ctx.stroke()

      // Text, with dimmer separators; shrink to fit if it's very long
      const scale = Math.min(1, (pillW - padX * 2) / textW)
      ctx.save()
      ctx.translate(cx - (textW * scale) / 2, cy)
      ctx.scale(scale, scale)
      let x = 0
      parts.forEach((p, i) => {
        if (i > 0) {
          x += gap
          ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
          ctx.fillText(SEP, x, 0)
          x += sepW + gap
        }
        ctx.fillStyle = i === 0 ? 'rgba(255, 255, 255, 0.96)' : 'rgba(255, 255, 255, 0.78)'
        ctx.fillText(p, x, 0)
        x += widths[i]!
      })
      ctx.restore()
    }
    this.texture.needsUpdate = true
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
    this.texture.dispose()
  }
}
