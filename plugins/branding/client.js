window.__ModuleLoader__.load({
  id: '@dsh-for-law/legal-suite',
  factory(require) {
    const { createElement: h, Fragment: ReactFragment, useState, useSyncExternalStore } = require('react');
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

    const diffNamespace = 'law-contract-diff';
    const diffKind = 'law-contract-diff';
    const diffTabId = '@dsh-for-law/legal-suite/contract-diff';
    const diffBodySlot = 'sidebar.right.pane.tab';
    const toolSlot = 'tool.call.toolview';
    const turnTailSlot = 'conversation.chat.turnTail';
    const turnTailId = '@dsh-for-law/legal-suite/contract-diff-action';
    const diffCopy = {
      en: {
        title: 'Contract diff', preparing: 'Preparing comparison…', running: 'Comparing documents…',
        failed: 'Comparison failed.', stopped: 'Comparison interrupted.', noPreview: 'No comparison preview is available.',
        open: 'Open', openLabel: 'Open contract diff in right sidebar', openFailed: 'Could not open the comparison. Try again in this session.',
        pair: '{index}. {original} → {revised}', reopen: 'Open a comparison from its reply in this conversation.',
        original: 'Original', revised: 'Revised', changes: 'Changes', preview: 'Showing {start}–{end} of {total} changes',
        more: 'More changes are available. Ask for the next page in this conversation.',
        none: 'No text changes found.', warnings: 'Comparison limitations',
        added: 'Added', deleted: 'Deleted', modified: 'Modified', moved: 'Moved', renumbered: 'Renumbered',
        unchangedSide: 'No text on this side.', emptyText: 'Empty text block.',
      },
      zh: {
        title: '合同对比', preparing: '正在准备对比…', running: '正在对比文档…',
        failed: '对比失败。', stopped: '对比已中断。', noPreview: '没有可用的对比预览。',
        open: '在右侧查看', openLabel: '在右侧查看合同对比', openFailed: '无法打开对比。请在此会话中重试。',
        pair: '{index}. {original} → {revised}', reopen: '请从此会话的比对回复下方打开一项对比。',
        original: '原稿', revised: '修订稿', changes: '变更', preview: '显示 {total} 处变更中的第 {start}–{end} 处',
        more: '还有更多变更。可在此会话中请求查看下一页。',
        none: '未发现文本变更。', warnings: '比较范围与限制',
        added: '新增', deleted: '删除', modified: '修改', moved: '移动', renumbered: '重新编号',
        unchangedSide: '此版本无对应文本。', emptyText: '空文本块。',
      },
    };
    const mutedCss = '.law-diff-muted { color: var(--dsw-alias-label-secondary); }';
    const diffToolCss = `${mutedCss}
      .law-diff-tool { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-width: 0; font-size: var(--dsh-content-font-size-secondary, 13px); }
      .law-diff-error { color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
      .law-diff-open { border: none; border-radius: 999px; padding: 4px 10px; background: var(--dsw-alias-button-floating-fill); color: var(--dsw-alias-label-primary); font: inherit; cursor: pointer; }
      .law-diff-open:hover { background: var(--dsw-alias-button-floating-hover); }
    `;
    const diffReplyCss = `${diffToolCss}
      .law-diff-reply { display: grid; gap: 8px; margin-block: 8px; }
      .law-diff-reply-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0; }
      .law-diff-reply-context { min-width: 0; overflow-wrap: anywhere; }
      .law-diff-reply .law-diff-open { display: inline-flex; align-items: center; gap: 8px; min-height: 36px; max-width: 100%; padding: 6px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); font-weight: 600; text-align: start; }
      .law-diff-reply .law-diff-open:hover { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-brand-primary); }
      .law-diff-reply .law-diff-open:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .law-diff-reply svg { flex: none; }
    `;
    const diffPaneCss = `${mutedCss}
      .law-diff-pane { box-sizing: border-box; height: 100%; overflow: auto; padding: 16px; color: var(--dsw-alias-label-primary); font-size: var(--dsh-content-font-size-secondary, 13px); line-height: 1.55; overflow-wrap: anywhere; }
      .law-diff-pane h2 { margin: 0 0 12px; font-size: 1.2em; }
      .law-diff-pane h3 { margin: 0; font-size: 1em; }
      .law-diff-pane p { margin: 4px 0 0; }
      .law-diff-pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: 8px; }
      .law-diff-files { margin: 0 0 12px; }
      .law-diff-files dt { color: var(--dsw-alias-label-secondary); }
      .law-diff-files dd { margin: 2px 0 0; }
      .law-diff-list { margin: 12px 0 0; padding: 0; display: grid; gap: 8px; list-style: none; }
      .law-diff-change { padding: 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; }
      .law-diff-change .law-diff-pair { margin-top: 8px; }
      .law-diff-side { min-width: 0; padding: 8px; border-radius: 6px; background: var(--dsw-alias-markdown-code-block); }
      .law-diff-before { border-inline-start: 2px solid var(--dsw-alias-state-error-primary); }
      .law-diff-after { border-inline-start: 2px solid var(--dsw-alias-state-success-primary); }
      .law-diff-text { white-space: pre-wrap; }
      .law-diff-warnings { margin-top: 12px; }
      .law-diff-warnings summary { cursor: pointer; }
    `;

    function isDiffSide(value) {
      return value === undefined || (value !== null && typeof value === 'object'
        && typeof value.location === 'string' && typeof value.text === 'string');
    }

    function readDiff(value) {
      if (!value || value.status !== 'ok' || typeof value.original !== 'string' || typeof value.revised !== 'string'
        || !Number.isSafeInteger(value.total) || !Array.isArray(value.changes) || value.total < value.changes.length
        || !Array.isArray(value.warnings) || value.warnings.some(item => typeof item !== 'string')
        || value.changes.some(change => !change || typeof change.id !== 'string' || typeof change.type !== 'string'
          || !isDiffSide(change.before) || !isDiffSide(change.after) || (!change.before && !change.after))) return null;
      return value;
    }

    function mountContractDiff(ctx) {
      const { locale, sidebarRight, sidebarRightTabs } = ctx;
      for (const [language, messages] of Object.entries(diffCopy)) {
        ctx.effect(() => locale.register(diffNamespace, language, messages));
      }
      const t = locale.bind(diffNamespace);
      const subscribe = notify => locale.subscribe(notify);
      const snapshot = () => locale.getSnapshot();
      const status = diff => {
        if (diff.total === 0) return t('none');
        if (diff.changes.length === 0) return t('noPreview');
        const offset = Number.isSafeInteger(diff.offset) && diff.offset >= 0 ? diff.offset : 0;
        return t('preview', { start: offset + 1, end: offset + diff.changes.length, total: diff.total });
      };
      const changeTitle = ({ type, before, after }) => t(
        ['added', 'deleted', 'modified', 'moved', 'renumbered'].includes(type)
          ? type : !before ? 'added' : !after ? 'deleted' : 'modified');
      const filename = path => path.split(/[\\/]/).pop() || path;

      function OpenDiffButton({ sessionId, diff, inReply, description }) {
        const [openFailed, setOpenFailed] = useState(false);
        function open() {
          // The controller targets the mounted session, not the originating row.
          if (!sessionId || sidebarRight.mounted.getSnapshot() !== sessionId) {
            setOpenFailed(true);
            return;
          }
          try {
            sidebarRight.openTab(diffKind, { params: { sessionId, diff } });
            setOpenFailed(false);
          } catch {
            setOpenFailed(true);
          }
        }
        const label = t('openLabel');
        const icon = inReply && h('svg', {
          width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, focusable: 'false',
        }, h('path', {
          d: 'M3 2.5h10A1.5 1.5 0 0 1 14.5 4v8a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12V4A1.5 1.5 0 0 1 3 2.5zm6 0v11',
          stroke: 'currentColor', strokeWidth: 1.25,
        }));
        return h(ReactFragment, null,
          h('button', { type: 'button', className: 'law-diff-open', onClick: open,
            'aria-label': description ? `${label}：${description}` : label }, icon, inReply ? label : t('open')),
          description && h('span', { className: 'law-diff-muted law-diff-reply-context' }, description),
          openFailed && h('span', { className: 'law-diff-error', role: 'alert' }, t('openFailed')));
      }

      function TurnDiffActions({ sessionId, turn, useChat }) {
        useSyncExternalStore(subscribe, snapshot);
        // The indexed Chat projection includes tool rows even with the process collapsed.
        const source = useChat(chat => chat.nodes.turnDataSource(turn.turn, 'tool-call'));
        const tools = useSyncExternalStore(source.subscribe, source.getSnapshot);
        const results = [];
        for (const { root } of tools) {
          if (root.kind !== 'tool-result' || root.isError || (root.name && root.name !== 'contract_diff')) continue;
          const diff = readDiff(root.meta?.contractDiff);
          if (diff) results.push({ diff, seq: root.seq });
        }
        if (!sessionId || results.length === 0) return null;
        results.sort((a, b) => a.seq - b.seq);
        return h('div', { className: 'law-diff-reply' }, h('style', null, diffReplyCss),
          results.map(({ diff, seq }, index) => {
            const description = results.length > 1 ? `${t('pair', {
              index: index + 1, original: filename(diff.original), revised: filename(diff.revised),
            })} · ${status(diff)}` : undefined;
            return h('div', { className: 'law-diff-reply-row', key: seq },
              h(OpenDiffButton, { sessionId, diff, inReply: true, description }));
          }));
      }

      function ToolResult({ phase, block, sessionId }) {
        useSyncExternalStore(subscribe, snapshot);
        const diff = phase === 'result' && !block.isError ? readDiff(block.meta?.contractDiff) : null;
        let detail;
        let failed = false;
        if (phase === 'preparing') detail = t('preparing');
        else if (phase === 'start') detail = t('running');
        else if (diff) detail = status(diff);
        else if (block.isError || typeof block.meta?.contractDiffError === 'string') {
          failed = true;
          detail = block.error?.code === 'INTERRUPTED' ? t('stopped') : (
            (typeof block.meta?.contractDiffError === 'string' && block.meta.contractDiffError)
            || block.error?.reason || t('failed'));
        } else detail = t('noPreview');
        return h('div', { className: 'law-diff-tool' }, h('style', null, diffToolCss),
          h('span', null, t('title')),
          h('span', { className: failed ? 'law-diff-error' : 'law-diff-muted' }, detail),
          diff && h(OpenDiffButton, { sessionId, diff }));
      }

      function Side({ side, before }) {
        return h('div', { className: `law-diff-side${side ? before ? ' law-diff-before' : ' law-diff-after' : ''}` },
          h('h3', null, t(before ? 'original' : 'revised')),
          side ? h(ReactFragment, null,
            h('p', { className: 'law-diff-muted' }, side.location),
            side.text ? h('p', { className: 'law-diff-text' }, side.text) : h('p', { className: 'law-diff-muted' }, t('emptyText')))
            : h('p', { className: 'law-diff-muted' }, t('unchangedSide')));
      }

      function DiffPane({ useTabInfo, sessionId }) {
        useSyncExternalStore(subscribe, snapshot);
        const { params, revision } = useTabInfo().tab.navigation;
        const diff = sessionId && params?.sessionId === sessionId && readDiff(params.diff);
        return h('section', { key: revision, className: 'law-diff-pane', 'aria-label': t('title') }, h('style', null, diffPaneCss),
          h('h2', null, t('title')),
          diff ? h(ReactFragment, null,
            h('dl', { className: 'law-diff-pair law-diff-files' },
              h('div', null, h('dt', null, t('original')), h('dd', { title: diff.original }, filename(diff.original))),
              h('div', null, h('dt', null, t('revised')), h('dd', { title: diff.revised }, filename(diff.revised)))),
            h('p', { className: 'law-diff-muted' }, status(diff)),
            Number.isSafeInteger(diff.nextOffset) && h('p', { className: 'law-diff-muted' }, t('more')),
            diff.warnings.length > 0 && h('details', { className: 'law-diff-warnings', open: true },
              h('summary', null, `${t('warnings')} (${diff.warnings.length})`),
              h('ul', null, diff.warnings.map((warning, index) => h('li', { key: index }, warning)))),
            diff.changes.length > 0 && h('ol', { className: 'law-diff-list', 'aria-label': t('changes') },
              diff.changes.map((change, index) => h('li', { key: `${change.id}:${index}`, className: 'law-diff-change' },
                h('strong', null, changeTitle(change)), ' ', h('code', { className: 'law-diff-muted' }, change.id),
                h('div', { className: 'law-diff-pair' }, h(Side, { side: change.before, before: true }), h(Side, { side: change.after })))))
          ) : h('p', { className: 'law-diff-muted' }, t('reopen')));
      }

      ctx.effect(() => sidebarRightTabs.register({ id: diffTabId, kind: diffKind, title: () => t('title') }));
      ctx.slots.inject(diffBodySlot, () => ctx.slots.register({ name: diffBodySlot, key: diffTabId }, DiffPane));
      ctx.slots.inject(toolSlot, () => ctx.slots.register({ name: toolSlot, key: 'contract_diff' }, ToolResult));
      ctx.slots.inject(turnTailSlot, () => ctx.slots.register({ name: turnTailSlot, id: turnTailId }, TurnDiffActions));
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
        ctx.inject(['sidebarRight', 'sidebarRightTabs'], mountContractDiff);
        ctx.slots.inject(markSlot, () => ctx.slots.inject(nameSlot, function* () {
          yield ctx.slots.register({ name: markSlot, priority }, BrandMark);
          yield ctx.slots.register({ name: nameSlot, priority }, BrandName);
        }));
      },
    };
  },
});
