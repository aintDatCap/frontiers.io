/** Presentation only: simulation quantities retain their full precision. */
export function formatQuantity(value: number, decimals = 1): string {
    if (!Number.isFinite(value)) return '—';
    const cutoff = 10 ** -decimals;
    if (value !== 0 && Math.abs(value) < cutoff) return (value < 0 ? '−' : '') + '<' + cutoff;
    return value.toLocaleString('en-US', { maximumFractionDigits: decimals });
}
export function formatCompact(value: number): string {
    if (!Number.isFinite(value)) return '—';
    if (Math.abs(value) < 1000) return formatQuantity(value);
    const divisor = Math.abs(value) >= 1e9 ? 1e9 : Math.abs(value) >= 1e6 ? 1e6 : 1e3;
    return (
        formatQuantity(value / divisor, 2) + (divisor === 1e9 ? 'B' : divisor === 1e6 ? 'M' : 'k')
    );
}
export function formatInput(value: number, precision = 3): string {
    return Number.isFinite(value) ? String(Number(value.toFixed(precision))) : '';
}
