window.__ModuleLoader__.load({
  id: 'dsh-tdx-screen',
  factory: (require) => {
    const module = { exports: {} }
    const React = require('react')
    const h = React.createElement

    const PANEL = 'tdx-screen'
    const SRC = '/tdx-screen/'
    const LABEL = { zh: '通达信选股', en: 'TDX screening' }
    const HELLO = 'tdx-screen:hello'

    let lang = 'zh'
    let scheme = 'light'
    const frames = new Set()

    function send(frame, message) {
      try {
        frame.contentWindow?.postMessage(message, location.origin)
      } catch {
        /* iframe 尚未加载 */
      }
    }

    function broadcast() {
      for (const frame of frames) {
        send(frame, { type: 'tdx-screen:scheme', scheme })
        send(frame, { type: 'tdx-screen:locale', lang })
      }
    }

    // iframe 加载完成时会主动报到一次，补上早期的主题/语言推送
    if (typeof window !== 'undefined' && !window.__dshTdxScreenHello) {
      window.__dshTdxScreenHello = true
      window.addEventListener('message', (event) => {
        if (event.origin !== location.origin) return
        if ((event.data || {}).type !== HELLO) return
        broadcast()
      })
    }

    function PanelIcon(props) {
      const size = (props && props.size) || 18
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none' },
        h('rect', { key: 'b1', x: 2.6, y: 13.5, width: 3.2, height: 7.5, rx: 1, fill: 'currentColor', opacity: 0.45 }),
        h('rect', { key: 'b2', x: 7.8, y: 8, width: 3.2, height: 13, rx: 1, fill: 'currentColor', opacity: 0.7 }),
        h('rect', { key: 'b3', x: 13, y: 10.5, width: 3.2, height: 10.5, rx: 1, fill: 'currentColor' }),
        h('circle', { key: 'lens', cx: 17.4, cy: 5.8, r: 3.1, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6 }),
        h('path', { key: 'grip', d: 'M19.7 8.1 21.4 9.8', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }),
      )
    }

    function Panel() {
      const ref = React.useRef(null)
      const [ready, setReady] = React.useState(false)

      React.useEffect(() => {
        const frame = ref.current
        if (!frame) return undefined
        frames.add(frame)
        send(frame, { type: 'tdx-screen:scheme', scheme })
        send(frame, { type: 'tdx-screen:locale', lang })
        return () => {
          frames.delete(frame)
        }
      }, [])

      return h(
        'div',
        { style: { position: 'relative', height: '100%', width: '100%', background: 'var(--dsw-alias-bg, transparent)' } },
        h('iframe', {
          ref,
          src: SRC,
          title: '通达信选股',
          allow: 'fullscreen',
          onLoad: () => {
            setReady(true)
            const frame = ref.current
            if (frame) {
              send(frame, { type: 'tdx-screen:scheme', scheme })
              send(frame, { type: 'tdx-screen:locale', lang })
            }
          },
          style: {
            width: '100%',
            height: '100%',
            border: 0,
            display: 'block',
            opacity: ready ? 1 : 0,
            transition: 'opacity .18s ease',
          },
        }),
      )
    }

    function apply(ctx) {
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL, order: 8, label: () => LABEL[lang] || LABEL.zh },
          PanelIcon,
        ),
      )
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, Panel))

      ctx.inject(['theme'], (c) => {
        const push = (snapshot) => {
          scheme = snapshot?.active?.colorScheme || 'light'
          broadcast()
        }
        try {
          push(c.theme.getTheme())
          c.on('theme/change', push)
        } catch {
          /* theme 服务版本差异 */
        }
      })

      ctx.inject(['locale'], (c) => {
        const push = (snapshot) => {
          lang = snapshot?.active || 'zh'
          broadcast()
        }
        try {
          push(c.locale.getSnapshot())
          c.on('locale/change', push)
        } catch {
          /* locale 服务版本差异 */
        }
      })
    }

    module.exports.isPlugin = true
    module.exports.inject = ['slots']
    module.exports.apply = apply
    return module.exports
  },
})
