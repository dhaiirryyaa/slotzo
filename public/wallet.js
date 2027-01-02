const slotzoWallet = (() => {
  const api = (qs = "", body) => mobileApi("?view=wallet" + qs, body);

  function mount() {
    if (window.player?.guest || ownerLogin) return;
    const card = document.createElement("section");
    card.className = "szWalletCard";
    card.innerHTML = "<p class='szWalletMuted'>Loading wallet…</p>";
    const profileCard = root.querySelector(".playerIdentity");
    if (profileCard?.querySelector("#proWallet")) {
      const wrap=document.createElement("details");
      wrap.innerHTML='<summary>SlotZo Wallet</summary>';
      wrap.append(card);
      profileCard.querySelector("#proWallet").append(wrap);
    }
    else root.append(card);

    async function load() {
      try {
        const w = await api();
        const summary=card.parentElement.querySelector("summary");
        if(summary){
          summary.innerHTML=icon("wallet")+'<span>SlotZo Wallet<br><strong>₹'+Number(w.balance).toLocaleString("en-IN")+'</strong> · Play credits</span><b>'+Number(w.referral_count)+' referrals ›</b>';
          paint();
        }
        const refMsg =
          "Join me on SlotZo and get ₹" +
          w.referral_bonus +
          " play credits! Use code " +
          w.referral_code +
          " on https://slotzo.in";
        card.innerHTML = `
          <div class="szWalletTop">
            <div>
              <small>SLOTZO WALLET · PLAY CREDITS</small>
              <h2>₹${Number(w.balance).toLocaleString("en-IN")}</h2>
            </div>
            <span class="szWalletBadge">${w.referral_count} referrals</span>
          </div>
          <div class="szRefStrip">
            <div>
              <small>Refer a friend · earn ₹${w.referral_bonus} each</small>
              <code>${safe(w.referral_code)}</code>
            </div>
            <div class="szRefBtns">
              <button type="button" class="chip" id="szCopyRef">Copy</button>
              <button type="button" class="chip active" id="shareReferral">Share ↗</button>
            </div>
          </div>
          <form id="szApplyRefForm" class="szRefForm">
            <input name="code" placeholder="Have a friend's code? (SLOTZO-...)" maxlength="16" style="text-transform:uppercase">
            <button type="submit" class="chip">Apply</button>
          </form>
          <details class="szWalletDetails">
            <summary>Cancellation &amp; refund slabs</summary>
            <div class="szSlabs">
              ${w.slabs
                .map(
                  (s) =>
                    `<div><span>${safe(s.window)}</span><strong>${s.percent}% credit</strong></div>`,
                )
                .join("")}
            </div>
          </details>
          <details class="szWalletDetails">
            <summary>Wallet activity (${w.ledger.length})</summary>
            <div class="szLedger">
              ${
                w.ledger
                  .map(
                    (l) => `<div class="szLedgerRow">
                      <div><strong>${safe(l.note || l.kind)}</strong><small>${safe(String(l.created_at).slice(0, 10))}</small></div>
                      <span class="${l.amount >= 0 ? "pos" : "neg"}">${l.amount >= 0 ? "+" : ""}₹${l.amount}</span>
                    </div>`,
                  )
                  .join("") || '<p class="szWalletMuted">No wallet transactions yet.</p>'
              }
            </div>
          </details>
        `;
        card.querySelector("#shareReferral").onclick = async () => {
          try {
            if(navigator.share) return await navigator.share({title:"Join SlotZo",text:refMsg});
            await navigator.clipboard.writeText(refMsg);
            slotzoToast("Invite copied. Paste it into a message.");
          } catch(err) {
            if(err.name!=="AbortError")popup('<h2>Share invitation</h2><textarea aria-label="Invitation" rows="5" readonly onclick="this.select()">'+safe(refMsg)+'</textarea>');
          }
        };
        card.querySelector("#szCopyRef").onclick = async () => {
          try {
            await navigator.clipboard.writeText(w.referral_code);
            slotzoToast("Referral code copied!");
          } catch {popup('<h2>Your referral code</h2><input readonly onclick="this.select()" value="'+safe(w.referral_code)+'">')}
        };
        card.querySelector("#szApplyRefForm").onsubmit = async (e) => {
          e.preventDefault();
          const code = e.target.elements.code.value.trim().toUpperCase();
          if (!code) return;
          const apply=e.target.querySelector("button");
          if(apply.disabled)return;
          apply.disabled=true;
          try {
            const res = await api("", { action: "applyReferral", code });
            slotzoToast("₹" + res.bonus + " referral credit added!");
            load();
          } catch (err) {
            apply.disabled=false;
            slotzoToast(err.message, true);
          }
        };
      } catch {
        const summary=card.parentElement.querySelector("summary");
        if(summary)summary.textContent="Wallet unavailable · Retry";
        card.innerHTML = "<p class='szWalletMuted'>Wallet temporarily unavailable.</p><button class='chip'>Retry</button>";
        card.querySelector("button").onclick=load;
      }
    }
    load();
  }

  return { mount };
})();
