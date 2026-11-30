/* Unknow OS · Account Risk Engine
   Enforces account-risk caps using manually logged phase P&L.
   Phase 1/2 hard limit: -6%; preserve a 0.25% buffer.
*/
(function(){
  "use strict";
  const $ = s => document.querySelector(s);
  const money = n => (n > 0 ? "+" : "") + Number(n || 0).toFixed(2) + "%";
  const floor2 = n => Math.floor((n + 1e-9) * 100) / 100;

  function mentalCap(){
    // No check-in means the user is backfilling historical trades.
    // Do not require a questionnaire or apply a mental execution cap to journal entries.
    if (typeof D === "undefined" || !D.checkin) return null;
    try {
      const v = String(state()[1] || "0%").replace("%","");
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(0,n) : 0;
    } catch (_) { return 0; }
  }

  function accountRisk(phase){
    phase = Number(phase || ($("#phase") && $("#phase").value) || 1);
    const pnl = typeof phasePnl === "function" ? Number(phasePnl(phase) || 0) : 0;
    const capMental = mentalCap();
    const historicalMode = capMental === null;
    let tierCap, marginCap = 1, blocked = false, reason = "";

    if (phase === 3) {
      // REAL account: use the app's conservative 0.50% base; do not assume challenge rules.
      tierCap = 0.50;
      reason = "Cuenta REAL: tope conservador de 0.50%; configura las reglas reales del broker por separado.";
    } else {
      if (pnl <= -6) {
        blocked = true; tierCap = 0; marginCap = 0;
        reason = "LÍMITE ABSOLUTO DE −6.00% ALCANZADO. Fase bloqueada.";
      } else {
        tierCap = pnl >= 3 ? 1.00 : pnl >= -2 ? 0.50 : pnl >= -4 ? 0.33 : 0.25;
        const remaining = 6 + pnl;
        // Keep 0.25% as a safety reserve: at -5.50%, cap remains 0.25%;
        // at -5.75%, no risk remains authorized.
        marginCap = floor2(Math.max(0, remaining - 0.25));
        if (pnl <= -5.75 || marginCap <= 0) {
          blocked = true; tierCap = 0; marginCap = 0;
          reason = "Margen insuficiente: se conserva un buffer de 0.25% antes del límite de −6%.";
        } else if (pnl <= -5) {
          reason = "Zona crítica: máximo 0.25% y buffer de seguridad hasta −6%.";
        } else if (pnl <= -3) {
          reason = "Drawdown: máximo 0.33% por operación.";
        } else if (pnl >= 3) {
          reason = "Objetivo de +3% alcanzado: hasta 1% solo si el estado mental lo permite.";
        } else {
          reason = "Riesgo limitado por la zona de cuenta y el estado mental.";
        }
      }
    }

    const accountCap = floor2(Math.min(tierCap, marginCap));
    const maxRisk = blocked ? 0 : historicalMode ? accountCap : floor2(Math.min(capMental, accountCap));
    const effectiveReason = blocked ? reason : historicalMode
      ? "MODO REGISTRO HISTÓRICO: puedes cargar operaciones anteriores sin cuestionario. El riesgo real se conserva tal como lo registres."
      : (capMental <= 0
        ? "El chequeo mental no autoriza nuevas ejecuciones. Puedes registrar operaciones históricas igualmente."
        : reason + " El motor aplica el menor entre riesgo mental, zona de cuenta y margen restante.");
    return {phase,pnl,remaining: phase===3 ? null : Math.max(0,6+pnl),mentalCap:capMental,tierCap,marginCap,maxRisk,accountCap,historicalMode,blocked:blocked||(!historicalMode&&maxRisk<=0),reason:effectiveReason};
  }

  function ensurePanel(){
    if ($("#accountRiskPanel")) return $("#accountRiskPanel");
    const form = $("#tradeForm");
    const submit = form && form.querySelector('button[type="submit"]');
    if (!form || !submit) return null;
    const panel = document.createElement("div");
    panel.id = "accountRiskPanel";
    panel.innerHTML = `
      <div class="are-head"><span>ACCOUNT RISK ENGINE</span><b id="areStatus">CALCULATING</b></div>
      <div class="are-grid">
        <div><small>PHASE P&L</small><strong id="arePnl">—</strong></div>
        <div><small>TO −6% LIMIT</small><strong id="areRemaining">—</strong></div>
        <div><small>MENTAL CAP</small><strong id="areMental">—</strong></div>
        <div><small>ACCOUNT CAP</small><strong id="areMax">—</strong></div>
      </div>
      <p id="areReason">El riesgo se calcula con las operaciones registradas manualmente.</p>
      <small class="are-foot">Cálculo basado en tu registro, no en el balance en vivo del broker. Slippage y pérdidas mayores al riesgo previsto pueden superar el límite.</small>`;
    form.insertBefore(panel, submit);
    return panel;
  }

  function updatePanel(){
    const panel = ensurePanel();
    if (!panel) return;
    const r = accountRisk($("#phase") ? $("#phase").value : 1);
    $("#areStatus").textContent = r.blocked ? "BLOCKED" : r.historicalMode ? "HISTORICAL LOG" : "AUTHORIZED";
    $("#areStatus").className = r.blocked ? "blocked" : "";
    $("#arePnl").textContent = money(r.pnl);
    $("#areRemaining").textContent = r.remaining === null ? "N/A" : money(r.remaining);
    $("#areMental").textContent = r.mentalCap === null ? "N/A" : r.mentalCap.toFixed(2) + "%";
    $("#areMax").textContent = r.maxRisk.toFixed(2) + "%";
    $("#areReason").textContent = r.reason;
    $("#areMax").className = r.blocked ? "blocked" : "";
    const input = $("#trisk");
    if (input) {
      if (r.historicalMode) {
        input.removeAttribute("max");
      } else {
        input.max = r.maxRisk.toFixed(2);
        if (Number(input.value) > r.maxRisk + 1e-9 || (Number(input.value) <= 0 && r.maxRisk > 0)) input.value = r.maxRisk.toFixed(2);
      }
    }
    const label = $("#formRisk");
    if (label) label.textContent = r.historicalMode ? "REGISTRO LIBRE · SIN CHEQUEO" : "MAX RISK " + r.maxRisk.toFixed(2) + "%";
    panel.style.borderColor = r.blocked ? "#58343a" : "#303030";
  }

  const style = document.createElement("style");
  style.textContent = `
    #accountRiskPanel{border:1px solid #303030;background:#080808;padding:15px;margin:6px 0 15px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
    .are-head{display:flex;justify-content:space-between;gap:10px;align-items:center;font-size:8px;letter-spacing:.15em;color:#777}
    .are-head b{color:#eee;font-size:8px}.are-head b.blocked,#areMax.blocked{color:#ff9ca8}
    .are-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:13px}
    .are-grid>div{border:1px solid #202020;padding:10px;min-width:0}
    .are-grid small{display:block;color:#606060;font-size:7px;letter-spacing:.1em}
    .are-grid strong{display:block;color:#eee;font-size:15px;margin-top:7px;overflow-wrap:anywhere}
    #areReason{font-size:9px;color:#aaa;line-height:1.5;margin:12px 0 5px}
    .are-foot{display:block;font-size:7px;line-height:1.5;color:#555}
    @media(max-width:520px){.are-grid{grid-template-columns:1fr 1fr}.are-grid strong{font-size:13px}}
  `;
  document.head.appendChild(style);

  // Recalculate when phase or risk changes.
  if ($("#phase")) $("#phase").addEventListener("change", updatePanel);
  if ($("#trisk")) $("#trisk").addEventListener("input", () => {
    const r = accountRisk($("#phase").value);
    if (!r.historicalMode && Number($("#trisk").value) > r.maxRisk) $("#trisk").value = r.maxRisk.toFixed(2);
    updatePanel();
  });

  // A changed mental check invalidates the previous authorization until recalculated.
  const invalidateCheck = () => {
    if (typeof D !== "undefined" && D.checkin) {
      D.checkin = null;
      if (typeof save === "function") save();
      if (typeof render === "function") render();
      updatePanel();
    }
  };
  ["stress","anxiety","energy","confidence","urgency"].forEach(id => {
    const el = $("#"+id);
    if (el) el.addEventListener("change", invalidateCheck);
  });
  document.querySelectorAll(".yn").forEach(el => el.addEventListener("click", invalidateCheck));

  // The engine advises and caps the suggested risk, but never prevents logging a trade for review.\n\n  // Wrap render so the cap stays current after saves, deletions, imports and cloud hydration.
  if (typeof window.render === "function") {
    const originalRender = window.render;
    window.render = function(){ originalRender.apply(this, arguments); updatePanel(); };
  }
  window.unknowOSAccountRisk = accountRisk;
  updatePanel();
  if (typeof render === "function") render();
})();