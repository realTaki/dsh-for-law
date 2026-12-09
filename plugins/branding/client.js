window.__ModuleLoader__.load({
  id: '@dsh-for-law/legal-suite',
  factory(require) {
    const { createElement: h, useSyncExternalStore } = require('react');
    const markSlot = 'sidebar.brand.mark';
    const nameSlot = 'sidebar.brand.name';
    const namespace = 'law-branding';

    function BrandMark({ size }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
        'aria-hidden': true, focusable: 'false', style: { display: 'block', flexShrink: 0 },
      }, h('path', {
        d: 'M12 3v17m-4 0h8M5 6h14M5 6 2 13h6L5 6Zm14 0-3 7h6l-3-7Z',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
      }));
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locale = ctx.locale;
        ctx.effect(() => locale.register(namespace, 'en', { productName: 'Legal workbench' }));
        ctx.effect(() => locale.register(namespace, 'zh', { productName: '法律工作台' }));
        const t = locale.bind(namespace);
        const subscribe = (notify) => locale.subscribe(notify);
        const snapshot = () => locale.getSnapshot();

        function BrandName() {
          useSyncExternalStore(subscribe, snapshot);
          const name = t('productName');
          return h('span', {
            title: name,
            style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
          }, name);
        }

        // Contribute both replacements only while both sidebar slots are declared.
        // Single slots reject equal priorities and render the lowest one. The shipped brand uses 0.
        const priority = -1;
        // DSH 0.2.2-rc.5 renders this trigger directly, outside the public slots.
        // Match its local CSS module name without pinning the generated hash.
        // The adjacent header corner still holds the right-sidebar toggle.
        ctx.effect(() => {
          const style = document.createElement('style');
          style.textContent = 'div:has(+ [data-conversation-header-corner]) button[data-context-menu-trigger][class*="_headerMenuButton"] { display: none; }';
          document.head.append(style);
          return () => style.remove();
        });
        // Hide only the new-session picker; retain the session header and Settings.
        const presetSlot = 'conversation.hero.agentPreset';
        ctx.slots.inject(presetSlot, () => ctx.slots.register({ name: presetSlot, priority }, () => null));
        ctx.slots.inject(markSlot, () => ctx.slots.inject(nameSlot, function* () {
          yield ctx.slots.register({ name: markSlot, priority }, BrandMark);
          yield ctx.slots.register({ name: nameSlot, priority }, BrandName);
        }));
      },
    };
  },
});
