const CSS = `
.eco{--eco-p:hsl(var(--primary, 221 83% 53%));--eco-pf:hsl(var(--primary-foreground, 0 0% 100%));--eco-b:hsl(var(--border, 214 32% 91%));--eco-m:hsl(var(--muted-foreground, 215 16% 47%));--eco-card:hsl(var(--card, 0 0% 100%));--eco-soft:hsl(var(--primary, 221 83% 53%) / .07);--eco-warn:hsl(36 92% 42%);--eco-warn-bg:hsl(43 96% 95%);--eco-err:hsl(0 68% 46%);--eco-err-bg:hsl(0 86% 97%);--eco-ok:hsl(158 64% 32%);--eco-ok-bg:hsl(152 60% 95%);
  direction:rtl;text-align:right;color:hsl(var(--foreground, 222 47% 11%));font-size:14px;line-height:1.55;display:grid;gap:16px;min-width:0}
.eco *{box-sizing:border-box}
/* Nested grid items and native inputs must shrink inside narrow RTL cards. */
.eco{grid-template-columns:minmax(0,1fr);max-width:100%;overflow-wrap:anywhere}
.eco *{min-width:0}
.eco input,.eco select,.eco textarea{max-width:100%}
.eco-chip,.eco-btn{max-width:100%;white-space:normal;overflow-wrap:anywhere}
.eco-section-body,.eco-field,.eco-source,.eco-goal,.eco-preview{grid-template-columns:minmax(0,1fr)}
.eco-card{background:var(--eco-card);border:1px solid var(--eco-b);border-radius:16px;padding:18px;min-width:0}
.eco-head{display:flex;flex-wrap:wrap;align-items:center;gap:14px;justify-content:space-between}
.eco-brand{display:flex;align-items:center;gap:12px;min-width:0}
.eco-brand img{width:40px;height:40px;border-radius:11px;flex-shrink:0}
.eco-title{margin:0;font-size:1.12rem;font-weight:800;letter-spacing:-.01em}
.eco-sub{margin:2px 0 0;color:var(--eco-m);font-size:.82rem}
.eco-h3{margin:0 0 4px;font-size:.98rem;font-weight:800}
.eco-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.eco-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
.eco-muted{color:var(--eco-m);font-size:.82rem}
.eco-label{display:block;font-weight:700;font-size:.84rem;margin-bottom:5px}
.eco-req{color:var(--eco-err);margin-inline-start:3px}
.eco-input,.eco-select,.eco-textarea{width:100%;border:1px solid var(--eco-b);border-radius:10px;padding:8px 11px;font:inherit;background:var(--eco-card);color:inherit;min-height:38px}
.eco-textarea{min-height:76px;resize:vertical}
.eco-input:focus,.eco-select:focus,.eco-textarea:focus{outline:2px solid var(--eco-p);outline-offset:1px}
.eco-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:10px;padding:8px 14px;font:inherit;font-weight:700;font-size:.84rem;border:1px solid var(--eco-b);background:var(--eco-card);color:inherit;cursor:pointer;min-height:36px;transition:transform .12s ease,opacity .12s}
.eco-btn:hover:not(:disabled){transform:translateY(-1px)}
.eco-btn:disabled{opacity:.5;cursor:not-allowed}
.eco-btn-primary{background:var(--eco-p);color:var(--eco-pf);border-color:transparent}
.eco-btn-ghost{border-color:transparent;background:transparent}
.eco-btn-sm{padding:5px 10px;min-height:30px;font-size:.78rem}
.eco-btn-danger{color:var(--eco-err)}
.eco-chip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--eco-b);border-radius:999px;padding:5px 12px;font:inherit;font-size:.8rem;background:var(--eco-card);color:inherit;cursor:pointer}
.eco-chip[aria-checked="true"],.eco-chip[aria-pressed="true"]{background:var(--eco-p);color:var(--eco-pf);border-color:transparent}
.eco-chip:disabled{cursor:default;opacity:.75}
.eco-chip-excl{border-style:dashed}
.eco-badge{display:inline-flex;align-items:center;border-radius:999px;padding:2px 9px;font-size:.72rem;font-weight:700;background:var(--eco-soft);color:var(--eco-p)}
.eco-badge-warn{background:var(--eco-warn-bg);color:var(--eco-warn)}
.eco-badge-ok{background:var(--eco-ok-bg);color:var(--eco-ok)}
.eco-tabs{display:flex;gap:4px;overflow-x:auto;padding:4px;background:var(--eco-soft);border-radius:14px}
.eco-tab{border:0;background:transparent;font:inherit;font-weight:700;font-size:.84rem;padding:8px 14px;border-radius:10px;cursor:pointer;white-space:nowrap;color:inherit}
.eco-tab[aria-selected="true"]{background:var(--eco-card);box-shadow:0 1px 3px hsl(var(--foreground, 222 47% 11%) / .08)}
.eco-criteria{border:1px solid var(--eco-b);border-radius:12px;padding:12px 16px;background:hsl(var(--background, 210 40% 98%));font-size:.82rem}
.eco-criteria h4{margin:0 0 6px;font-size:.9rem;font-weight:800}
.eco-criteria ol{margin:0;padding-inline-start:20px;display:grid;gap:3px}
.eco-criteria p{margin:6px 0 0;color:var(--eco-m)}
.eco-generate-actions{display:flex;align-items:center;justify-content:space-between;gap:12px}
.eco-generate-actions .eco-muted{margin:0}
.eco-workspace-toolbar{align-items:flex-start}
.eco-term{padding:7px 2px;white-space:normal}
.eco-source-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.eco-source-check{display:flex;align-items:center;gap:8px;flex-wrap:wrap;cursor:pointer;font-weight:700}
.eco-source-check input{width:20px;height:20px;accent-color:var(--eco-p);flex:none}
.eco-source-meta{flex:none}
.eco-alert{border-radius:12px;padding:11px 14px;font-size:.84rem;display:flex;gap:10px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}
.eco-alert-err{background:var(--eco-err-bg);color:var(--eco-err)}
.eco-alert-warn{background:var(--eco-warn-bg);color:hsl(30 80% 28%)}
.eco-alert-ok{background:var(--eco-ok-bg);color:var(--eco-ok)}
.eco-section{border:1px solid var(--eco-b);border-radius:14px;padding:0;overflow:hidden}
.eco-section>summary{cursor:pointer;padding:12px 16px;font-weight:800;display:flex;justify-content:space-between;gap:8px;list-style:none;background:var(--eco-soft)}
.eco-section>summary::-webkit-details-marker{display:none}
.eco-section-body{padding:14px 16px;display:grid;gap:16px}
.eco-section-note:not(.is-open) .eco-section-note-content,.eco-section-note:not(.is-open) .eco-section-note-label{display:none}
.eco-section-note.is-open .eco-section-note-content{display:block}
.eco-section-note.is-open .eco-section-note-label{display:block}
.eco-section-note-toggle,.eco-optional-note>.eco-btn{min-height:44px}
.eco-optional-note-collapsed{display:none}
.eco-domain-stepper{display:none}
.eco-step-navigation{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.eco-step-navigation .eco-btn{min-height:44px}
.eco-field{display:grid;gap:6px;padding-bottom:14px;border-bottom:1px dashed var(--eco-b)}
.eco-field:last-child{border-bottom:0;padding-bottom:0}
.eco-source{border:1px solid var(--eco-b);border-inline-start:4px solid var(--eco-p);border-radius:12px;padding:12px 14px;display:grid;gap:8px}
.eco-source[data-selected="true"]{background:var(--eco-soft)}
.eco-kv{display:grid;grid-template-columns:minmax(120px,32%) 1fr;gap:4px 12px;font-size:.84rem}
.eco-kv dt{color:var(--eco-m)}
.eco-kv dd{margin:0;white-space:pre-wrap;word-break:break-word}
.eco-empty{color:var(--eco-m);font-style:italic}
.eco-skel{height:14px;border-radius:7px;background:linear-gradient(90deg,var(--eco-soft),hsl(var(--primary, 221 83% 53%) / .14),var(--eco-soft));background-size:200% 100%;animation:eco-sh 1.3s linear infinite}
@keyframes eco-sh{to{background-position:-200% 0}}
.eco-goal{border:1px solid var(--eco-b);border-radius:12px;padding:12px;display:grid;gap:10px}
.eco-preview{border:1px solid var(--eco-b);border-radius:14px;padding:16px;display:grid;gap:14px;background:hsl(var(--background, 210 40% 98%))}
.eco-preview h4{margin:0 0 6px;font-size:.9rem;font-weight:800;color:var(--eco-p)}
.eco-table{width:100%;border-collapse:collapse;font-size:.82rem}
.eco-table th,.eco-table td{border:1px solid var(--eco-b);padding:7px 9px;vertical-align:top;text-align:right}
.eco-table th{background:var(--eco-soft);font-weight:800}
.eco-blank{display:inline-block;min-width:160px;border-bottom:1px solid currentColor;color:var(--eco-m)}
.eco-fade{animation:eco-in .28s ease both}
@keyframes eco-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.eco-env-row{display:flex;align-items:center;gap:8px;min-width:0}.eco-env-row .eco-input{flex:1;min-width:0;min-height:44px}.eco-env-id{font-family:monospace;font-size:.72rem;white-space:nowrap}
.eco-btn{min-height:40px}
@media (max-width:640px){
  .eco-grid2{grid-template-columns:1fr}.eco-env-row{flex-wrap:wrap}.eco-btn{min-height:44px}
  .eco-head{flex-wrap:wrap}.eco-kv{grid-template-columns:1fr}.eco-card{padding:14px}
  .eco-workspace-toolbar{display:grid;grid-template-columns:minmax(0,1fr);gap:6px}
  .eco-workspace-toolbar>.eco-tabs{width:100%;max-width:100%}
  .eco-term{padding-inline:4px}
  .eco-step-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));overflow:visible;gap:6px}
  .eco-step-tabs .eco-tab{min-height:44px;white-space:normal;line-height:1.25;padding:8px 7px}
  .eco-source-head{align-items:flex-start;flex-direction:column}
  .eco-source-meta{white-space:normal}
  .eco-generate-actions{align-items:stretch;flex-direction:column}
  .eco-generate-actions .eco-btn{width:100%}
  .eco-criteria{padding:11px 12px}
  .eco-field .eco-row[role="radiogroup"],.eco-field .eco-row[role="group"]{display:grid;grid-template-columns:minmax(0,1fr)}
  .eco-field .eco-chip{width:100%;min-height:48px;justify-content:flex-start;text-align:right;border-radius:12px;padding:10px 12px}
  .eco-domain-stepper{position:sticky;top:0;z-index:9;display:flex;gap:6px;overflow-x:auto;overscroll-behavior-x:contain;padding:6px;background:rgba(255,255,255,.96);border-block:1px solid var(--eco-b);backdrop-filter:blur(10px)}
  .eco-domain-stepper .eco-tab{display:inline-flex;align-items:center;gap:8px;min-height:44px;flex:none;white-space:nowrap}
  .eco-questionnaire-domain[data-mobile-inactive="true"]{display:none}
  .eco-field>.eco-btn-sm{min-height:44px}
  .eco-section-note-toggle{display:inline-flex;min-height:44px}
  .eco input,.eco select,.eco textarea{font-size:16px}
  .eco-sticky-footer{position:sticky;bottom:0;z-index:10;padding:10px 0 calc(8px + env(safe-area-inset-bottom));background:rgba(255,255,255,.96);backdrop-filter:blur(10px)}
  .eco-sticky-footer .eco-btn{width:100%;min-height:48px}
}
`;

export function EcoStyles() {
  return <style>{CSS}</style>;
}
