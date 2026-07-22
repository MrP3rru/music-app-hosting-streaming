import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './CinematicMode.css'

const CINEMATIC_FAMILIES = [
  { id: 'oled', label: 'OLED' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'orbit', label: 'Orbity' },
  { id: 'wave', label: 'Fale' },
  { id: 'ribbon', label: 'Wstegi' },
  { id: 'lotus', label: 'Lotus' },
  { id: 'skyline', label: 'Bars' },
  { id: 'stars', label: 'Stars' },
  { id: 'bloom', label: 'Bloom' },
  { id: 'mesh', label: 'Mesh' },
  { id: 'rain', label: 'Rain' },
  { id: 'kaleido', label: 'Kaleido' },
  { id: 'galaxy', label: 'Galaxy' },
  { id: 'prism', label: 'Prism' },
  { id: 'beads', label: 'Beads' },
  { id: 'nebula', label: 'Nebula' },
  { id: 'tunnel', label: 'Tunnel' },
]

const CINEMATIC_PALETTES = [
  { name: 'Ice', hue: 188, rgb: [76, 230, 255], rgb2: [90, 130, 255] },
  { name: 'Amber', hue: 34, rgb: [255, 176, 74], rgb2: [255, 86, 54] },
  { name: 'Violet', hue: 272, rgb: [174, 105, 255], rgb2: [58, 205, 255] },
  { name: 'Mint', hue: 156, rgb: [92, 255, 185], rgb2: [64, 180, 255] },
  { name: 'Rose', hue: 330, rgb: [255, 92, 175], rgb2: [255, 170, 78] },
  { name: 'Gold', hue: 46, rgb: [255, 216, 92], rgb2: [74, 230, 210] },
  { name: 'Blue', hue: 212, rgb: [74, 155, 255], rgb2: [106, 238, 255] },
  { name: 'Lime', hue: 104, rgb: [166, 255, 82], rgb2: [60, 220, 190] },
  { name: 'Ruby', hue: 352, rgb: [255, 72, 92], rgb2: [140, 92, 255] },
  { name: 'Mono', hue: 198, rgb: [218, 244, 255], rgb2: [105, 170, 190] },
]

const CINEMATIC_PRESETS = Array.from({ length: 160 }, (_, index) => {
  const family = CINEMATIC_FAMILIES[index % CINEMATIC_FAMILIES.length]
  const palette = CINEMATIC_PALETTES[Math.floor(index / CINEMATIC_FAMILIES.length) % CINEMATIC_PALETTES.length]
  const step = Math.floor(index / CINEMATIC_FAMILIES.length) % CINEMATIC_PALETTES.length

  return {
    id: `cinematic-${String(index + 1).padStart(3, '0')}`,
    label: `${family.label} ${String(step + 1).padStart(2, '0')}`,
    family: family.id,
    palette,
    speed: 0.72 + (step % 5) * 0.08,
    density: 0.82 + (step % 4) * 0.1,
    intensity: 0.82 + (step % 5) * 0.08,
    wobble: 0.54 + (step % 6) * 0.07,
  }
})

function CinematicMode({
  open,
  onClose,
  energyRef,
  isPlaying,
  title,
  subtitle,
  artUrl,
}) {
  const [presetIndex, setPresetIndex] = useState(() => {
    const stored = localStorage.getItem('cinematic-preset')
    const found = CINEMATIC_PRESETS.findIndex((preset) => preset.id === stored)
    return found >= 0 ? found : 0
  })
  const [controlsVisible, setControlsVisible] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)
  const canvasRef = useRef(null)
  const shellRef = useRef(null)
  const rafRef = useRef(0)
  const idleTimerRef = useRef(0)
  const energySmoothRef = useRef(0)
  const lastEnergyRef = useRef(0)
  const onCloseRef = useRef(onClose)
  const pointsRef = useRef([])
  const preset = CINEMATIC_PRESETS[presetIndex] || CINEMATIC_PRESETS[0]

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  function nextPreset() {
    setPresetIndex((current) => {
      const next = (current + 1) % CINEMATIC_PRESETS.length
      localStorage.setItem('cinematic-preset', CINEMATIC_PRESETS[next].id)
      return next
    })
  }

  function randomPreset(event) {
    event.preventDefault()
    setPresetIndex((current) => {
      const next = (current + 1 + Math.floor(Math.random() * (CINEMATIC_PRESETS.length - 1))) % CINEMATIC_PRESETS.length
      localStorage.setItem('cinematic-preset', CINEMATIC_PRESETS[next].id)
      return next
    })
  }

  function showControls() {
    setControlsVisible(true)
    window.clearTimeout(idleTimerRef.current)
    idleTimerRef.current = window.setTimeout(() => setControlsVisible(false), 2400)
  }

  async function toggleFullscreen() {
    const node = shellRef.current
    if (!node) return

    const nextFullscreen = !fullscreen
    window.playerBridge?.setWindowFullscreen?.(nextFullscreen)
    setFullscreen(nextFullscreen)
  }

  useEffect(() => {
    if (!open) return

    const onKeyDown = (event) => {
      if (event.key === 'Escape') onCloseRef.current?.()
    }

    window.addEventListener('keydown', onKeyDown)
    showControls()
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.clearTimeout(idleTimerRef.current)
      window.playerBridge?.setWindowFullscreen?.(false)
      setFullscreen(false)
    }
  }, [open])

  useEffect(() => {
    if (!open) return

    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d', { alpha: false })
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    function resize() {
      const width = Math.max(1, window.innerWidth)
      const height = Math.max(1, window.innerHeight)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const count = Math.max(150, Math.floor((width * height) / (7200 / preset.density)))
      pointsRef.current = Array.from({ length: count }, (_, i) => ({
        angle: (i / count) * Math.PI * 2,
        radius: 40 + Math.random() * Math.max(width, height) * 0.72,
        speed: 0.12 + Math.random() * 0.55,
        size: 0.7 + Math.random() * 2.3,
        hue: Math.random() * 360,
      }))
    }

    function draw(ts = 0) {
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      const cx = width / 2
      const cy = height / 2
      const rawEnergy = isPlaying ? Math.min(1, Math.max(0, energyRef?.current || 0)) : 0.04
      const smoothing = rawEnergy > energySmoothRef.current ? 0.82 : 0.28
      energySmoothRef.current += (rawEnergy - energySmoothRef.current) * smoothing
      const energy = Math.min(1, energySmoothRef.current * preset.intensity)
      const kick = Math.max(0, rawEnergy - lastEnergyRef.current) * 3.2
      lastEnergyRef.current += (rawEnergy - lastEnergyRef.current) * 0.55
      const beat = 0.74 + energy * 2.25
      const time = ts * 0.001
      const speedTime = time * preset.speed
      const hue = preset.palette.hue
      const c1 = preset.palette.rgb
      const c2 = preset.palette.rgb2

      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = preset.family === 'oled'
        ? `rgba(0, 0, 0, ${isPlaying ? 0.28 : 0.42})`
        : `rgba(3, 5, 12, ${isPlaying ? 0.2 : 0.34})`
      ctx.fillRect(0, 0, width, height)

      if (preset.family === 'oled') {
        ctx.globalCompositeOperation = 'lighter'

        const baseRadius = Math.min(width, height) * 0.2
        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) * 0.52)
        glow.addColorStop(0, `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, ${0.1 + energy * 0.24})`)
        glow.addColorStop(0.36, `rgba(${c2[0]}, ${c2[1]}, ${c2[2]}, ${0.04 + energy * 0.12})`)
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ctx.fillStyle = glow
        ctx.fillRect(0, 0, width, height)

        for (let ring = 0; ring < Math.floor(10 * preset.density); ring++) {
          const radius = baseRadius + ring * 31 + Math.sin(speedTime * 1.2 + ring) * (4 + energy * 20)
          ctx.beginPath()
          ctx.arc(cx, cy, radius, 0, Math.PI * 2)
          ctx.strokeStyle = `hsla(${hue + ring * 7}, 92%, 66%, ${0.1 + energy * 0.24})`
          ctx.lineWidth = 1 + energy * 2.6
          ctx.stroke()
        }

        const bars = Math.floor(88 * preset.density)
        for (let i = 0; i < bars; i++) {
          const angle = (i / bars) * Math.PI * 2
          const wave = Math.sin(speedTime * 2.2 + i * 0.42) * 0.5 + 0.5
          const len = 12 + wave * 38 + energy * 92
          const inner = baseRadius + 78 + Math.sin(i + speedTime) * 3
          const outer = inner + len
          ctx.beginPath()
          ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner)
          ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer)
          ctx.strokeStyle = `hsla(${hue + i * 0.7}, 96%, 68%, ${0.14 + energy * 0.5})`
          ctx.lineWidth = 1.4 + energy * 2.8
          ctx.stroke()
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'orbit') {
        const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) * 0.68)
        bg.addColorStop(0, `rgba(${Math.floor(c1[0] * 0.08)}, ${Math.floor(c1[1] * 0.12)}, ${Math.floor(c1[2] * 0.18)}, ${0.72 + energy * 0.12})`)
        bg.addColorStop(0.55, `rgba(14, 10, 26, ${0.46 + energy * 0.12})`)
        bg.addColorStop(1, 'rgba(0, 0, 0, 0.96)')
        ctx.fillStyle = bg
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        for (let orbit = 0; orbit < Math.floor(13 * preset.density); orbit++) {
          const radiusX = Math.min(width, height) * (0.12 + orbit * 0.032) + energy * 58
          const radiusY = radiusX * (0.42 + (orbit % 3) * 0.08)
          const rot = speedTime * (0.13 + orbit * 0.012)
          ctx.save()
          ctx.translate(cx, cy)
          ctx.rotate(rot + orbit * 0.37)
          ctx.beginPath()
          ctx.ellipse(0, 0, radiusX, radiusY, 0, 0, Math.PI * 2)
          ctx.strokeStyle = `hsla(${hue + orbit * 13}, 88%, 64%, ${0.1 + energy * 0.24})`
          ctx.lineWidth = 1.1 + energy * 2.2
          ctx.stroke()

          const dotAngle = speedTime * (0.7 + orbit * 0.1) + orbit
          const dotX = Math.cos(dotAngle) * radiusX
          const dotY = Math.sin(dotAngle) * radiusY
          ctx.beginPath()
          ctx.arc(dotX, dotY, 4 + energy * 12, 0, Math.PI * 2)
          ctx.fillStyle = `hsla(${hue + 24 + orbit * 13}, 96%, 70%, ${0.38 + energy * 0.52})`
          ctx.fill()
          ctx.restore()
        }

        const pulseRadius = Math.min(width, height) * (0.08 + energy * 0.05)
        const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, pulseRadius * 2.4)
        core.addColorStop(0, `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, ${0.36 + energy * 0.34})`)
        core.addColorStop(0.45, `rgba(${c2[0]}, ${c2[1]}, ${c2[2]}, ${0.2 + energy * 0.25})`)
        core.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ctx.fillStyle = core
        ctx.fillRect(cx - pulseRadius * 3, cy - pulseRadius * 3, pulseRadius * 6, pulseRadius * 6)

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'aurora') {
        ctx.globalCompositeOperation = 'source-over'
        const bg = ctx.createLinearGradient(0, 0, 0, height)
        bg.addColorStop(0, 'rgba(1, 6, 15, 0.94)')
        bg.addColorStop(0.52, `rgba(${Math.floor(c2[0] * 0.06)}, ${Math.floor(c2[1] * 0.08)}, ${Math.floor(c2[2] * 0.16)}, 0.82)`)
        bg.addColorStop(1, 'rgba(0, 0, 0, 0.96)')
        ctx.fillStyle = bg
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const bands = Math.floor(6 + preset.density * 4)
        for (let band = 0; band < bands; band++) {
          const yBase = height * (0.22 + band * 0.09)
          const amp = height * (0.035 + energy * 0.045) * (1 + band * 0.08)
          const gradient = ctx.createLinearGradient(0, yBase - amp * 2, 0, yBase + amp * 2)
          gradient.addColorStop(0, `hsla(${hue + band * 16}, 92%, 64%, 0)`)
          gradient.addColorStop(0.5, `hsla(${hue + band * 16}, 92%, 64%, ${0.14 + energy * 0.22})`)
          gradient.addColorStop(1, `hsla(${hue + 60 + band * 10}, 92%, 60%, 0)`)
          ctx.fillStyle = gradient
          ctx.beginPath()
          ctx.moveTo(0, height)
          for (let x = 0; x <= width; x += 22) {
            const y = yBase
              + Math.sin(x * 0.008 + speedTime * (0.9 + band * 0.08)) * amp
              + Math.sin(x * 0.017 - speedTime * 0.55 + band) * amp * 0.42
            ctx.lineTo(x, y)
          }
          ctx.lineTo(width, height)
          ctx.closePath()
          ctx.fill()
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'wave') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(0, 2, 8, 0.9)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const lines = Math.floor(12 * preset.density)
        for (let line = 0; line < lines; line++) {
          const yBase = height * (0.2 + line / (lines + 1) * 0.62)
          const amp = 18 + line * 1.8 + energy * 46
          ctx.beginPath()
          for (let x = 0; x <= width; x += 10) {
            const y = yBase
              + Math.sin(x * 0.012 + speedTime * (1.4 + line * 0.04)) * amp
              + Math.cos(x * 0.025 - speedTime * 0.8 + line) * amp * 0.26
            if (x === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.strokeStyle = `hsla(${hue + line * 9}, 92%, ${58 + energy * 14}%, ${0.12 + energy * 0.18})`
          ctx.lineWidth = 1.1 + energy * 2.1
          ctx.stroke()
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'ribbon') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(2, 3, 10, 0.9)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const ribbons = Math.floor(7 * preset.density)
        for (let r = 0; r < ribbons; r++) {
          const offset = (r - ribbons / 2) * 28
          ctx.beginPath()
          for (let i = 0; i <= 180; i++) {
            const t = i / 180
            const x = t * width
            const y = cy + offset
              + Math.sin(t * Math.PI * 2 + speedTime * (0.9 + r * 0.08)) * (70 + energy * 70)
              + Math.sin(t * Math.PI * 6 - speedTime * 0.6 + r) * (16 + energy * 22)
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.strokeStyle = `hsla(${hue + r * 18}, 92%, 64%, ${0.14 + energy * 0.28})`
          ctx.lineWidth = 4 + energy * 7
          ctx.stroke()
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'lotus') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(0, 0, 0, 0.92)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const petals = 8 + (presetIndex % 5) * 2
        const layers = Math.floor(4 + preset.density * 3)
        for (let layer = layers; layer >= 0; layer--) {
          const base = Math.min(width, height) * (0.09 + layer * 0.038) + energy * 28
          ctx.beginPath()
          for (let i = 0; i <= 360; i++) {
            const angle = (i / 360) * Math.PI * 2
            const petal = Math.abs(Math.sin(angle * petals * 0.5 + speedTime * (0.25 + layer * 0.03)))
            const radius = base + petal * (48 + energy * 58)
            const x = cx + Math.cos(angle) * radius
            const y = cy + Math.sin(angle) * radius
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.closePath()
          ctx.strokeStyle = `hsla(${hue + layer * 18}, 92%, ${60 + layer * 2}%, ${0.1 + energy * 0.22})`
          ctx.lineWidth = 1.2 + energy * 2.5
          ctx.stroke()
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'skyline') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(1, 3, 10, 0.9)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const bars = Math.floor(84 * preset.density)
        const gap = width / bars
        for (let i = 0; i < bars; i++) {
          const x = i * gap
          const wave = Math.sin(i * 0.28 + speedTime * 2.1) * 0.5 + 0.5
          const wave2 = Math.sin(i * 0.09 - speedTime * 0.8) * 0.5 + 0.5
          const h = height * (0.08 + wave * 0.18 + wave2 * 0.08 + energy * 0.34)
          const y = height - h
          const grad = ctx.createLinearGradient(0, y, 0, height)
          grad.addColorStop(0, `hsla(${hue + i * 0.9}, 95%, 68%, ${0.35 + energy * 0.35})`)
          grad.addColorStop(1, `hsla(${hue + 42 + i * 0.5}, 95%, 48%, 0.04)`)
          ctx.fillStyle = grad
          ctx.fillRect(x + 1, y, Math.max(2, gap - 3), h)
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'stars') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(0, 0, 0, 0.82)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        for (const point of pointsRef.current) {
          point.radius -= 0.18 + energy * 1.25
          point.angle += point.speed * 0.0018 * preset.speed
          if (point.radius < 4) {
            point.radius = Math.max(width, height) * (0.35 + Math.random() * 0.45)
            point.angle = Math.random() * Math.PI * 2
          }
          const x = cx + Math.cos(point.angle) * point.radius
          const y = cy + Math.sin(point.angle) * point.radius
          const size = point.size * (0.65 + energy * 1.6)
          ctx.beginPath()
          ctx.arc(x, y, size, 0, Math.PI * 2)
          ctx.fillStyle = `hsla(${hue + point.hue * 0.08}, 90%, 78%, ${0.22 + energy * 0.56})`
          ctx.fill()
        }

        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(width, height) * (0.14 + energy * 0.08))
        glow.addColorStop(0, `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, ${0.16 + energy * 0.28})`)
        glow.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = glow
        ctx.fillRect(cx - width * 0.25, cy - height * 0.25, width * 0.5, height * 0.5)

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'bloom') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(0, 0, 0, 0.92)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const blooms = Math.floor(18 * preset.density)
        for (let i = 0; i < blooms; i++) {
          const angle = (i / blooms) * Math.PI * 2 + speedTime * (0.18 + (i % 4) * 0.03)
          const orbit = Math.min(width, height) * (0.12 + (i % 6) * 0.055)
          const x = cx + Math.cos(angle * (1 + (i % 3) * 0.15)) * orbit
          const y = cy + Math.sin(angle * (0.8 + (i % 4) * 0.1)) * orbit
          const radius = 42 + (i % 5) * 18 + energy * (90 + (i % 4) * 22)
          const bloom = ctx.createRadialGradient(x, y, 0, x, y, radius)
          bloom.addColorStop(0, `hsla(${hue + i * 18}, 96%, 68%, ${0.22 + energy * 0.3})`)
          bloom.addColorStop(0.35, `hsla(${hue + 46 + i * 8}, 92%, 58%, ${0.09 + energy * 0.16})`)
          bloom.addColorStop(1, 'rgba(0,0,0,0)')
          ctx.fillStyle = bloom
          ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
        }

        for (let ring = 0; ring < 7; ring++) {
          ctx.beginPath()
          ctx.arc(cx, cy, Math.min(width, height) * (0.16 + ring * 0.07) + energy * 38, 0, Math.PI * 2)
          ctx.strokeStyle = `hsla(${hue + ring * 18}, 92%, 66%, ${0.08 + energy * 0.16})`
          ctx.lineWidth = 1.2 + energy * 2.5
          ctx.stroke()
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'mesh') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(0, 1, 6, 0.88)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const cols = 18
        const rows = 11
        const gapX = width / (cols - 1)
        const gapY = height / (rows - 1)
        for (let row = 0; row < rows; row++) {
          ctx.beginPath()
          for (let col = 0; col < cols; col++) {
            const x = col * gapX
            const y = row * gapY
              + Math.sin(speedTime * 1.6 + col * 0.48 + row * 0.7) * (18 + energy * 54)
              + Math.cos(speedTime * 0.9 + col * 0.22) * kick * 56
            if (col === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.strokeStyle = `hsla(${hue + row * 12}, 92%, 64%, ${0.08 + energy * 0.2})`
          ctx.lineWidth = 1 + energy * 2
          ctx.stroke()
        }
        for (let col = 0; col < cols; col += 2) {
          ctx.beginPath()
          for (let row = 0; row < rows; row++) {
            const x = col * gapX + Math.sin(speedTime + row) * (10 + energy * 26)
            const y = row * gapY
            if (row === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.strokeStyle = `hsla(${hue + 70 + col * 6}, 88%, 62%, ${0.05 + energy * 0.13})`
          ctx.lineWidth = 1
          ctx.stroke()
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'rain') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(0, 3, 8, 0.86)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const drops = Math.floor(90 * preset.density)
        for (let i = 0; i < drops; i++) {
          const x = (i * 97.3 + Math.sin(i) * 80) % width
          const y = (speedTime * (90 + energy * 280) + i * 41) % (height + 180) - 120
          const len = 18 + (i % 6) * 5 + energy * 70
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + Math.sin(speedTime + i) * (5 + kick * 20), y + len)
          ctx.strokeStyle = `hsla(${hue + i * 0.9}, 92%, 70%, ${0.12 + energy * 0.34})`
          ctx.lineWidth = 1 + (i % 3) * 0.35 + energy * 1.4
          ctx.stroke()
        }
        const pool = ctx.createRadialGradient(cx, height * 0.92, 0, cx, height * 0.92, width * 0.5)
        pool.addColorStop(0, `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, ${0.06 + energy * 0.18})`)
        pool.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = pool
        ctx.fillRect(0, height * 0.58, width, height * 0.42)

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'kaleido') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(0, 0, 0, 0.9)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const slices = 10 + (presetIndex % 5) * 2
        for (let slice = 0; slice < slices; slice++) {
          ctx.save()
          ctx.translate(cx, cy)
          ctx.rotate((Math.PI * 2 * slice) / slices + speedTime * 0.12)
          ctx.beginPath()
          for (let i = 0; i <= 130; i++) {
            const t = i / 130
            const radius = Math.min(width, height) * (0.07 + t * 0.45)
            const x = radius + Math.cos(t * Math.PI * 3 + speedTime) * (26 + energy * 74)
            const y = Math.sin(t * Math.PI * 5 - speedTime * 0.8) * (26 + kick * 120)
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.strokeStyle = `hsla(${hue + slice * 18}, 96%, 66%, ${0.1 + energy * 0.26})`
          ctx.lineWidth = 1.4 + energy * 3
          ctx.stroke()
          ctx.restore()
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'galaxy') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(0, 0, 0, 0.84)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        for (const point of pointsRef.current) {
          point.angle += (0.002 + point.speed * 0.002) * preset.speed * beat
          const arm = Math.sin(point.radius * 0.012 + speedTime) * (22 + energy * 42)
          const x = cx + Math.cos(point.angle + point.radius * 0.006) * (point.radius + arm)
          const y = cy + Math.sin(point.angle + point.radius * 0.006) * (point.radius * 0.58 + arm * 0.3)
          const size = point.size * (0.8 + energy * 1.8)
          ctx.beginPath()
          ctx.arc(x, y, size, 0, Math.PI * 2)
          ctx.fillStyle = `hsla(${hue + point.hue * 0.16}, 92%, 74%, ${0.16 + energy * 0.5})`
          ctx.fill()
        }
        const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(width, height) * (0.18 + kick * 0.12))
        core.addColorStop(0, `rgba(${c2[0]}, ${c2[1]}, ${c2[2]}, ${0.18 + energy * 0.32})`)
        core.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = core
        ctx.fillRect(cx - width * 0.3, cy - height * 0.3, width * 0.6, height * 0.6)

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'prism') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(1, 2, 8, 0.9)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const facets = Math.floor(20 * preset.density)
        for (let i = 0; i < facets; i++) {
          const angle = speedTime * (0.18 + (i % 5) * 0.02) + i * 0.74
          const radius = Math.min(width, height) * (0.08 + (i % 9) * 0.045) + energy * 46
          const x = cx + Math.cos(angle) * radius
          const y = cy + Math.sin(angle * 1.3) * radius * 0.7
          const size = 36 + (i % 6) * 20 + energy * 82
          ctx.beginPath()
          ctx.moveTo(x, y - size * 0.56)
          ctx.lineTo(x + size * 0.55, y + size * 0.34)
          ctx.lineTo(x - size * 0.55, y + size * 0.34)
          ctx.closePath()
          ctx.fillStyle = `hsla(${hue + i * 19}, 94%, 62%, ${0.05 + energy * 0.16})`
          ctx.strokeStyle = `hsla(${hue + i * 19}, 96%, 72%, ${0.14 + energy * 0.28})`
          ctx.lineWidth = 1 + energy * 2
          ctx.fill()
          ctx.stroke()
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'beads') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(0, 1, 5, 0.88)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const strands = Math.floor(8 * preset.density)
        for (let strand = 0; strand < strands; strand++) {
          const y = height * (0.18 + strand / (strands + 1) * 0.66)
          for (let i = 0; i < 34; i++) {
            const x = (i / 33) * width
            const wave = Math.sin(i * 0.6 + strand + speedTime * (1.2 + strand * 0.04))
            const size = 2.5 + (wave * 0.5 + 0.5) * 4 + energy * 10
            ctx.beginPath()
            ctx.arc(x, y + wave * (18 + energy * 42), size, 0, Math.PI * 2)
            ctx.fillStyle = `hsla(${hue + strand * 16 + i * 2}, 94%, 68%, ${0.18 + energy * 0.44})`
            ctx.fill()
          }
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'nebula') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(0, 0, 0, 0.82)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'lighter'

        const clouds = Math.floor(24 * preset.density)
        for (let i = 0; i < clouds; i++) {
          const angle = i * 2.399 + speedTime * (0.06 + (i % 6) * 0.01)
          const radius = Math.min(width, height) * (0.06 + (i % 10) * 0.045)
          const x = cx + Math.cos(angle) * radius + Math.sin(speedTime + i) * energy * 70
          const y = cy + Math.sin(angle * 1.2) * radius * 0.78
          const cloudRadius = 70 + (i % 7) * 24 + energy * 110
          const cloud = ctx.createRadialGradient(x, y, 0, x, y, cloudRadius)
          cloud.addColorStop(0, `hsla(${hue + i * 15}, 94%, 66%, ${0.1 + energy * 0.2})`)
          cloud.addColorStop(0.45, `hsla(${hue + 80 + i * 9}, 92%, 58%, ${0.035 + energy * 0.1})`)
          cloud.addColorStop(1, 'rgba(0,0,0,0)')
          ctx.fillStyle = cloud
          ctx.fillRect(x - cloudRadius, y - cloudRadius, cloudRadius * 2, cloudRadius * 2)
        }

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      if (preset.family === 'pulse') {
        const bands = Math.floor(112 * preset.density)
        const baseRadius = Math.min(width, height) * 0.16
        ctx.globalCompositeOperation = 'lighter'
        for (let i = 0; i < bands; i++) {
          const angle = (i / bands) * Math.PI * 2
          const waveA = Math.sin(speedTime * 3.2 + i * 0.18)
          const waveB = Math.sin(speedTime * 6.4 + i * 0.67)
          const len = 18 + (waveA * 0.5 + 0.5) * 44 + (waveB * 0.5 + 0.5) * energy * 130
          const inner = baseRadius + Math.sin(speedTime + i * 0.2) * 10
          const outer = inner + len
          ctx.beginPath()
          ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner)
          ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer)
          ctx.strokeStyle = `hsla(${hue + i * 1.4}, 96%, ${60 + energy * 18}%, ${0.16 + energy * 0.52})`
          ctx.lineWidth = 1 + energy * 3.2
          ctx.stroke()
        }

        ctx.beginPath()
        ctx.arc(cx, cy, baseRadius * (0.72 + energy * 0.42), 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, ${0.18 + energy * 0.28})`
        ctx.fill()

        rafRef.current = requestAnimationFrame(draw)
        return
      }

      const tunnelGradient = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(width, height) * 0.72)
      tunnelGradient.addColorStop(0, `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, ${0.13 + energy * 0.16})`)
      tunnelGradient.addColorStop(0.36, `rgba(${c2[0]}, ${c2[1]}, ${c2[2]}, ${0.09 + energy * 0.16})`)
      tunnelGradient.addColorStop(0.72, `hsla(${hue + 70}, 90%, 55%, ${0.08 + energy * 0.12})`)
      tunnelGradient.addColorStop(1, 'rgba(0, 0, 0, 0.92)')
      ctx.fillStyle = tunnelGradient
      ctx.fillRect(0, 0, width, height)

      ctx.globalCompositeOperation = 'lighter'

      for (let ring = 0; ring < Math.floor(31 * preset.density); ring++) {
        const phase = ring * 0.52 + speedTime * (0.95 + energy * 1.4)
        const radius = ((ring * 39 + speedTime * 78 * beat) % (Math.max(width, height) * 0.72)) + 12
        const alpha = Math.max(0, 1 - radius / (Math.max(width, height) * 0.72)) * (0.18 + energy * 0.32)
        ctx.beginPath()
        for (let i = 0; i <= 180; i++) {
          const angle = (i / 180) * Math.PI * 2
          const wobble = Math.sin(angle * 5 + phase) * (8 + energy * 42 * preset.wobble)
          const r = radius + wobble
          const x = cx + Math.cos(angle + speedTime * 0.1) * r
          const y = cy + Math.sin(angle - speedTime * 0.08) * r
          if (i === 0) ctx.moveTo(x, y)
          else ctx.lineTo(x, y)
        }
        ctx.closePath()
        ctx.strokeStyle = `hsla(${hue + ring * 10 + energy * 110}, 96%, 63%, ${alpha})`
        ctx.lineWidth = 1 + energy * 3
        ctx.stroke()
      }

      const bars = Math.floor(112 * preset.density)
      const barBase = Math.min(width, height) * 0.18
      for (let i = 0; i < bars; i++) {
        const angle = (i / bars) * Math.PI * 2
        const wave = Math.sin(speedTime * 3.6 + i * 0.37) * 0.5 + 0.5
        const pulse = Math.sin(speedTime * 8.2 + i * 1.8) * 0.5 + 0.5
        const len = 18 + wave * 60 + pulse * energy * 165
        const inner = barBase + Math.sin(speedTime + i) * 10
        const outer = inner + len
        const x1 = cx + Math.cos(angle) * inner
        const y1 = cy + Math.sin(angle) * inner
        const x2 = cx + Math.cos(angle) * outer
        const y2 = cy + Math.sin(angle) * outer
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.strokeStyle = `hsla(${hue + 120 + i * 2 + energy * 90}, 95%, ${55 + energy * 22}%, ${0.17 + energy * 0.6})`
        ctx.lineWidth = 1.2 + energy * 3.5
        ctx.stroke()
      }

      for (const point of pointsRef.current) {
        point.angle += point.speed * 0.0055 * beat * preset.speed
        point.radius -= 0.34 + energy * 3.2
        if (point.radius < 12) {
          point.radius = Math.max(width, height) * (0.45 + Math.random() * 0.35)
          point.hue = Math.random() * 360
        }
        const spiral = point.angle + point.radius * 0.006 + speedTime * 0.24
        const x = cx + Math.cos(spiral) * point.radius
        const y = cy + Math.sin(spiral) * point.radius
        ctx.beginPath()
        ctx.arc(x, y, point.size * (0.9 + energy * 2), 0, Math.PI * 2)
        ctx.fillStyle = `hsla(${hue + point.hue + speedTime * 42}, 100%, 68%, ${0.22 + energy * 0.62})`
        ctx.fill()
      }

      ctx.globalCompositeOperation = 'source-over'
      const shade = ctx.createRadialGradient(cx, cy, Math.min(width, height) * 0.1, cx, cy, Math.max(width, height) * 0.72)
      shade.addColorStop(0, 'rgba(255,255,255,0.015)')
      shade.addColorStop(1, 'rgba(0,0,0,0.22)')
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, width, height)

      rafRef.current = requestAnimationFrame(draw)
    }

    resize()
    window.addEventListener('resize', resize)
    rafRef.current = requestAnimationFrame(draw)

    return () => {
      cancelAnimationFrame(rafRef.current)
      window.removeEventListener('resize', resize)
    }
    }, [open, energyRef, isPlaying, preset])

  if (!open) return null

  return createPortal(
    <div
      ref={shellRef}
      className={`cinematic-mode${controlsVisible ? '' : ' idle'}`}
      role="dialog"
      aria-modal="true"
      aria-label="Cinematic mode"
      onMouseMove={showControls}
      onPointerDown={showControls}
    >
      <canvas ref={canvasRef} className="cinematic-canvas" />
      <div className="cinematic-vignette" />
      <div className="cinematic-now">
        {artUrl ? <img src={artUrl} alt="" /> : <div className="cinematic-art-fallback" />}
        <div className="cinematic-copy">
          <span className={`cinematic-live${isPlaying ? ' on' : ''}`}>{isPlaying ? 'LIVE' : 'PAUSE'}</span>
          <strong>{title || 'Cinematic mode'}</strong>
          <span>{subtitle || 'Winamp style visualizer'}</span>
        </div>
      </div>
      <button className="cinematic-preset" type="button" onClick={nextPreset} onContextMenu={randomPreset} title="Zmień tryb animacji">
        <span>{preset.label}</span>
        <small>{presetIndex + 1}/{CINEMATIC_PRESETS.length}</small>
      </button>
      <button className="cinematic-fullscreen" type="button" onClick={toggleFullscreen} title={fullscreen ? 'Wyjdź z pełnego ekranu' : 'Pełny ekran'}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          {fullscreen ? (
            <path fill="currentColor" d="M7 14H5v5h5v-2H7v-3zm0-4h3V8H7V5H5v5h2zm10 7h-3v2h5v-5h-2v3zm-3-9h3v3h2V5h-5v2z" />
          ) : (
            <path fill="currentColor" d="M5 5h6v2H7v4H5V5zm12 2h-4V5h6v6h-2V7zM7 17h4v2H5v-6h2v4zm10-4h2v6h-6v-2h4v-4z" />
          )}
        </svg>
      </button>
      <button className="cinematic-close" type="button" onClick={onClose} title="Zamknij">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="currentColor" d="M18.3 5.71 12 12l6.3 6.29-1.41 1.41L10.59 13.41 4.29 19.7 2.88 18.29 9.17 12 2.88 5.71 4.29 4.3l6.3 6.29 6.3-6.29z" />
        </svg>
      </button>
    </div>,
    document.body
  )
}

export default CinematicMode
