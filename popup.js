const $ = (id) => document.getElementById(id);
const salvar = (dados) => chrome.storage.local.set(dados);

(async () => {
  const c = await chrome.storage.local.get(PADROES);
  const explicar = () => {
    $("linhaSublinhar").hidden = $("linhaJunto").hidden = $("motor").value !== "local";
    $("privacidade").textContent = $("motor").value === "local"
      ? "O texto é revisado neste computador e não sai dele."
      : "O texto do campo é enviado ao servidor do LanguageTool. Evite usar com informações confidenciais.";
  };
  $("motor").value = c.motor;
  explicar();
  $("motor").onchange = () => { explicar(); salvar({ motor: $("motor").value }); };
  $("idioma").value = c.idioma;
  $("botao").checked = c.botao;
  $("automatico").checked = c.automatico;
  $("abrirJunto").checked = c.abrirJunto;
  $("sublinhar").checked = c.sublinhar;
  $("dicionario").textContent = c.palavras.length ? `Meu dicionário (${c.palavras.length})` : "Meu dicionário";
  $("dicionario").onclick = () => chrome.runtime.openOptionsPage();
  $("abrirJunto").onchange = () => salvar({ abrirJunto: $("abrirJunto").checked });

  $("sublinhar").onchange = () => salvar({ sublinhar: $("sublinhar").checked });
  $("idioma").onchange = () => salvar({ idioma: $("idioma").value });
  $("botao").onchange = () => salvar({ botao: $("botao").checked });
  $("automatico").onchange = () => salvar({ automatico: $("automatico").checked });

  const atalho = (await chrome.commands.getAll()).find((x) => x.name === "revisar")?.shortcut;
  if (atalho) $("atalho").textContent = `, ou use ${atalho}`;

  const [aba] = await chrome.tabs.query({ active: true, currentWindow: true });
  const host = await chrome.tabs.sendMessage(aba.id, { tipo: "site" }, { frameId: 0 }).catch(() => null);
  if (!host) return;
  $("linhaSite").hidden = false;
  $("nomeSite").textContent = host;
  $("site").checked = !c.sitesBloqueados.includes(host);
  $("site").onchange = async () => {
    const { sitesBloqueados } = await chrome.storage.local.get(PADROES);
    const outros = sitesBloqueados.filter((h) => h !== host);
    await salvar({ sitesBloqueados: $("site").checked ? outros : [...outros, host] });
  };
})();
