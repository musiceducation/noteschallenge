/**
 * Vanilla wiring for Motion, NumberFlow, dnd-kit, and Bézier easing,
 * plus native equivalents of the React-only libraries on real screens.
 */
(function () {
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var Bezier = window.BezierEasing && (window.BezierEasing.default || window.BezierEasing);
    var easeOut = typeof Bezier === 'function' ? Bezier(0.22, 1, 0.36, 1) : function (t) { return t; };
    var Motion = window.Motion || {};
    var NUMBER_IDS = [
        'hubAsideLevel', 'hubAsideExp', 'hubAsideBest1', 'hubAsideBest2',
        'appHomeLevel', 'appHomeExp',
        'scoreDisplay', 'comboDisplay',
        'g3Score', 'g4Score'
    ];

    function bezierCss(easingFn, steps) {
        var n = steps || 12;
        var parts = [];
        for (var i = 0; i <= n; i++) {
            var t = i / n;
            parts.push(easingFn(t).toFixed(4));
        }
        return 'linear(' + parts.join(', ') + ')';
    }

    document.documentElement.style.setProperty('--ease-out-soft', bezierCss(easeOut));

    function readNumber(text) {
        var raw = String(text == null ? '' : text).trim();
        if (!raw || raw === '---' || raw === '--') return null;
        var n = Number(raw.replace(/[^\d.-]/g, ''));
        return Number.isFinite(n) ? n : null;
    }

    function bindNumberFlow(flow) {
        var proto = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
        Object.defineProperty(flow, 'textContent', {
            configurable: true,
            get: function () {
                return flow.__notesValue == null ? '' : String(flow.__notesValue);
            },
            set: function (value) {
                var n = readNumber(value);
                if (n == null) {
                    proto.set.call(flow, value);
                    flow.__notesValue = value;
                    return;
                }
                flow.__notesValue = n;
                if (typeof flow.update === 'function') flow.update(n);
                else proto.set.call(flow, String(n));
            }
        });
    }

    function upgradeNumbers() {
        if (!window.customElements || !customElements.get('number-flow')) return;
        NUMBER_IDS.forEach(function (id) {
            var el = document.getElementById(id);
            if (!el || el.tagName === 'NUMBER-FLOW') return;
            var flow = document.createElement('number-flow');
            flow.id = id;
            if (el.className) flow.className = el.className;
            var initial = readNumber(el.textContent);
            bindNumberFlow(flow);
            el.replaceWith(flow);
            if (initial != null) flow.textContent = String(initial);
        });
    }

    function ensureGlassFilter() {
        if (document.getElementById('notesLiquidGlass')) return;
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('width', '0');
        svg.setAttribute('height', '0');
        svg.style.position = 'absolute';
        svg.innerHTML =
            '<filter id="notesLiquidGlass" x="-20%" y="-20%" width="140%" height="140%">' +
            '<feTurbulence type="fractalNoise" baseFrequency="0.012 0.04" numOctaves="2" seed="3" result="noise"/>' +
            '<feDisplacementMap in="SourceGraphic" in2="noise" scale="18" xChannelSelector="R" yChannelSelector="G"/>' +
            '</filter>';
        document.body.appendChild(svg);
    }

    function mountGlass(el, options) {
        if (!el || el.classList.contains('liquid-glass')) return;
        var elastic = !options || options.elastic !== false;
        el.classList.add('liquid-glass');
        var refract = document.createElement('span');
        refract.className = 'liquid-glass-refract';
        refract.setAttribute('aria-hidden', 'true');
        var shine = document.createElement('span');
        shine.className = 'liquid-glass-shine';
        shine.setAttribute('aria-hidden', 'true');
        el.insertBefore(shine, el.firstChild);
        el.insertBefore(refract, el.firstChild);
        el.addEventListener('pointermove', function (ev) {
            var rect = el.getBoundingClientRect();
            var x = ((ev.clientX - rect.left) / rect.width) * 100;
            var y = ((ev.clientY - rect.top) / rect.height) * 100;
            el.style.setProperty('--glass-x', x + '%');
            el.style.setProperty('--glass-y', y + '%');
            if (elastic && !reduceMotion && Motion.animate) {
                var dx = (ev.clientX - (rect.left + rect.width / 2)) / rect.width;
                var dy = (ev.clientY - (rect.top + rect.height / 2)) / rect.height;
                Motion.animate(el, { scaleX: 1 + dx * 0.012, scaleY: 1 + dy * 0.012 }, { type: 'spring', stiffness: 260, damping: 22 });
            }
        });
        el.addEventListener('pointerleave', function () {
            if (elastic && !reduceMotion && Motion.animate) {
                Motion.animate(el, { scaleX: 1, scaleY: 1 }, { type: 'spring', stiffness: 280, damping: 24 });
            }
        });
    }

    function splitHubTitle() {
        var title = document.getElementById('hubTitleText');
        if (!title || title.dataset.split === '1') return;
        var text = title.textContent || '';
        title.dataset.split = '1';
        title.classList.add('hub-title-split');
        title.textContent = '';
        Array.prototype.forEach.call(text, function (ch, i) {
            var span = document.createElement('span');
            span.className = 'hub-title-char';
            span.style.setProperty('--i', String(i));
            span.textContent = ch;
            title.appendChild(span);
        });
    }

    function bindSprings() {
        if (reduceMotion || !Motion.animate) return;
        document.querySelectorAll('.hub-game-card, .app-game-row, .btn-start, .hub-filter-pill, .sound-toggle').forEach(function (el) {
            el.addEventListener('pointerdown', function () {
                Motion.animate(el, { scale: 0.97 }, { type: 'spring', stiffness: 500, damping: 28 });
            });
            el.addEventListener('pointerup', function () {
                Motion.animate(el, { scale: 1 }, { type: 'spring', stiffness: 420, damping: 18 });
            });
            el.addEventListener('pointerleave', function () {
                Motion.animate(el, { scale: 1 }, { type: 'spring', stiffness: 420, damping: 20 });
            });
        });

        var toggle = document.getElementById('soundToggle');
        if (toggle) {
            toggle.addEventListener('click', function () {
                Motion.animate(toggle, { rotate: [0, -12, 0] }, { type: 'spring', stiffness: 420, damping: 16 });
            });
        }
    }

    function bindStudioSwitch() {
        var btn = document.getElementById('studioDemoToggle');
        if (!btn) return;
        var knob = btn.querySelector('.studio-demo-toggle-knob');
        if (!knob) return;
        function sync(animated) {
            var on = btn.getAttribute('aria-pressed') === 'true';
            var x = on ? 18 : 0;
            if (!animated || reduceMotion || !Motion.animate) {
                knob.style.transform = 'translateX(' + x + 'px)';
                return;
            }
            Motion.animate(knob, { transform: 'translateX(' + x + 'px)' }, { type: 'spring', stiffness: 520, damping: 28 });
        }
        sync(false);
        btn.addEventListener('click', function () {
            requestAnimationFrame(function () { sync(true); });
        });
    }

    function bindShimmer() {
        document.querySelectorAll('.btn-start').forEach(function (btn) {
            btn.classList.add('magic-shimmer');
        });
    }

    var timelineManager = null;
    var timelineSortables = [];

    function destroyTimelineSort() {
        timelineSortables.forEach(function (item) {
            try { item.destroy(); } catch (e) {}
        });
        timelineSortables = [];
        if (timelineManager) {
            try { timelineManager.destroy(); } catch (e) {}
            timelineManager = null;
        }
    }

    function bindTimelineSort(root, onReorder) {
        destroyTimelineSort();
        if (!root || !window.DndKit || !DndKit.DragDropManager || !DndKit.Sortable) return;
        var slots = Array.prototype.slice.call(root.querySelectorAll('.composer-timeline-slot-list .composer-slot.is-filled'));
        if (slots.length < 2) return;
        timelineManager = new DndKit.DragDropManager();
        slots.forEach(function (slot, index) {
            slot.classList.add('is-sortable');
            var id = slot.getAttribute('data-tl-unpick') || ('slot-' + index);
            timelineSortables.push(new DndKit.Sortable({
                id: id,
                index: index,
                element: slot,
                transition: { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
            }, timelineManager));
        });
        timelineManager.monitor.addEventListener('dragstart', function (event) {
            var el = event.operation && event.operation.source && event.operation.source.element;
            if (el) {
                el.classList.add('is-dragging');
                el.setAttribute('data-dragged', '1');
            }
        });
        timelineManager.monitor.addEventListener('dragend', function (event) {
            slots.forEach(function (slot) { slot.classList.remove('is-dragging'); });
            if (event.canceled) return;
            var source = event.operation && event.operation.source;
            if (!source || !DndKit.isSortable(source)) return;
            var tries = 0;
            (function emitStableOrder() {
                var ids = Array.prototype.map.call(root.querySelectorAll('.composer-timeline-slot-list .composer-slot.is-filled'), function (slot) {
                    return slot.getAttribute('data-tl-unpick');
                }).filter(Boolean);
                var unique = ids.filter(function (id, idx) { return ids.indexOf(id) === idx; });
                if (ids.length === unique.length && unique.length >= 2) {
                    if (typeof onReorder === 'function') onReorder(unique);
                    return;
                }
                if (++tries > 20) return;
                requestAnimationFrame(emitStableOrder);
            })();
        });
    }

    function boot() {
        upgradeNumbers();
        ensureGlassFilter();
        mountGlass(document.querySelector('#screen-hub .lobby-head'));
        mountGlass(document.getElementById('musicPanel'), { elastic: false });
        mountGlass(document.querySelector('.app-tab-bar'), { elastic: false });
        splitHubTitle();
        bindSprings();
        bindStudioSwitch();
        bindShimmer();
    }

    window.NotesMotion = {
        easeOut: easeOut,
        bindTimelineSort: bindTimelineSort,
        destroyTimelineSort: destroyTimelineSort
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
