import './ui-tooltip.css';

/** One local, noninteractive tooltip for command metrics. Essential values also stay in the HUD. */
export function installInterfaceTooltips(root: HTMLElement) {
    const tooltip = document.createElement('div');
    tooltip.id = 'command-tooltip';
    tooltip.className = 'command-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    tooltip.hidden = true;
    document.body.append(tooltip);

    let active: HTMLElement | null = null;
    let pending: number | undefined;
    let describedBy: string | null = null;
    const observer = new MutationObserver(() => {
        if (active && !active.isConnected) hide();
    });

    function hide() {
        window.clearTimeout(pending);
        pending = undefined;
        observer.disconnect();
        if (active) {
            if (describedBy === null) active.removeAttribute('aria-describedby');
            else active.setAttribute('aria-describedby', describedBy);
        }
        active = null;
        describedBy = null;
        tooltip.hidden = true;
    }

    function show(target: HTMLElement) {
        hide();
        const text = target.dataset.tooltip;
        if (!text || !target.isConnected) return;
        active = target;
        describedBy = target.getAttribute('aria-describedby');
        target.setAttribute(
            'aria-describedby',
            [describedBy, tooltip.id].filter(Boolean).join(' '),
        );
        tooltip.textContent = text;
        tooltip.hidden = false;
        const anchor = target.getBoundingClientRect();
        const bounds = tooltip.getBoundingClientRect();
        tooltip.style.left =
            Math.max(8, Math.min(anchor.left, window.innerWidth - bounds.width - 8)) + 'px';
        tooltip.style.top =
            (anchor.bottom + bounds.height + 8 <= window.innerHeight
                ? anchor.bottom + 5
                : Math.max(8, anchor.top - bounds.height - 5)) + 'px';
        observer.observe(root, { childList: true, subtree: true });
    }

    const trigger = (target: EventTarget | null) =>
        target instanceof Element ? target.closest<HTMLElement>('[data-tooltip]') : null;

    root.addEventListener('pointerover', (event) => {
        const target = trigger(event.target);
        if (!target || event.pointerType === 'touch') return;
        if (target === active) {
            window.clearTimeout(pending);
            return;
        }
        if (event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) return;
        hide();
        pending = window.setTimeout(() => show(target), 250);
    });
    root.addEventListener('pointerout', (event) => {
        const target = trigger(event.target);
        if (
            target &&
            !(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))
        ) {
            window.clearTimeout(pending);
            if (!active || active !== target) hide();
            else if (!target.matches(':focus-visible')) pending = window.setTimeout(hide, 180);
        }
    });
    tooltip.addEventListener('pointerenter', () => window.clearTimeout(pending));
    tooltip.addEventListener('pointerleave', (event) => {
        if (
            !active?.matches(':focus-visible') &&
            !(event.relatedTarget instanceof Node && active?.contains(event.relatedTarget))
        )
            hide();
    });
    root.addEventListener('focusin', (event) => {
        const target = trigger(event.target);
        if (target?.matches(':focus-visible')) show(target);
    });
    root.addEventListener('focusout', (event) => {
        if (trigger(event.target)) hide();
    });
    root.addEventListener('pointerdown', hide);
    window.addEventListener('resize', hide);
    window.addEventListener('scroll', hide, true);
    window.addEventListener(
        'keydown',
        (event) => {
            if (event.key === 'Escape' && active) {
                hide();
                event.preventDefault();
                event.stopImmediatePropagation();
            }
        },
        true,
    );
}
