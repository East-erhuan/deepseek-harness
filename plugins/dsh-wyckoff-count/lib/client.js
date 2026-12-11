window.__ModuleLoader__.load({
  id: 'dsh-wyckoff-count',
  factory: (require) => {
    const module = { exports: {} }
    const React = require('react')
    const h = React.createElement

    const PANEL = 'wyckoff-count'
    const SRC = '/wyckoff-count/'
    const LABEL = { zh: '威科夫计数法', en: 'Wyckoff Count' }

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
        send(frame, { type: 'wyckoff-count:scheme', scheme })
        send(frame, { type: 'wyckoff-count:locale', lang })
      }
    }

    function PanelIcon(props) {
      const size = (props && props.size) || 18
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        h('path', { key: 'x1', d: 'M4 20l3-3M7 20l-3-3' }),
        h('path', { key: 'x2', d: 'M10 16l3-3M13 16l-3-3' }),
        h('path', { key: 'x3', d: 'M16 12l3-3M19 12l-3-3' }),
        h('circle', { key: 'o1', cx: 8, cy: 7, r: 1.7 }),
        h('circle', { key: 'o2', cx: 14, cy: 4.5, r: 1.7 }),
        h('path', { key: 'base', d: 'M3 21h18', strokeDasharray: '3 2' }),
      )
    }

    function Panel() {
      const ref = React.useRef(null)
      const [ready, setReady] = React.useState(false)

      React.useEffect(() => {
        const frame = ref.current
        if (!frame) return undefined
        frames.add(frame)
        send(frame, { type: 'wyckoff-count:scheme', scheme })
        send(frame, { type: 'wyckoff-count:locale', lang })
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
          title: '威科夫计数法',
          allow: 'fullscreen',
          onLoad: () => setReady(true),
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
          { name: 'sidebar.panellist', id: PANEL, order: 7, label: () => LABEL[lang] || LABEL.zh },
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
