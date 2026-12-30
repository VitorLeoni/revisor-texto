let config = { ...PADROES };
let campo = null;
let texto = "";
let erros = [];
let pedido = 0;
let ocupado = false;
let temporizador;
const ignorados = new Set();

const siteAtual = (() => {
  const origens = location.ancestorOrigins;
  try { return new URL(origens?.length ? origens[origens.length - 1] : location.href).hostname; }
  catch { return location.hostname; }
})();
const bloqueado = () => config.sitesBloqueados.includes(siteAtual);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

const ehCampoSimples = (el) => el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;

function acharCampo(el) {
  if (!(el instanceof HTMLElement)) return null;
  if (ehCampoSimples(el)) {
    if (el.disabled || el.readOnly) return null;
    if (el instanceof HTMLInputElement && !["text", "search"].includes(el.type)) return null;
    if (/^(cc-|one-time-code|username|.*password)/.test(el.autocomplete)) return null;
    return el;
  }
  if (!el.isContentEditable) return null;
  while (el.parentElement?.isContentEditable) el = el.parentElement;
  return el;
}

function campoFocado() {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return acharCampo(el);
}

function mapear(raiz) {
  let saida = "";
  const partes = [];
  const quebra = () => { if (saida && !saida.endsWith("\n")) saida += "\n"; };
  const andar = (no, fixo) => {
    if (no.nodeType === Node.TEXT_NODE) {
      const pre = getComputedStyle(no.parentElement ?? raiz).whiteSpace.startsWith("pre");
      let t = no.data.replace(/\u00a0/g, " ");
      if (!pre) t = t.replace(/[\n\t]/g, " ");
      partes.push({ no: fixo ? null : no, inicio: saida.length, fim: saida.length + t.length });
      saida += t;
    } else if (no.nodeType === Node.ELEMENT_NODE) {
      if (no.tagName === "BR") { saida += "\n"; return; }
      const display = getComputedStyle(no).display;
      if (display === "none") return;
      const bloco = no !== raiz && !/^(inline|contents)/.test(display);
      if (bloco) quebra();
      for (const filho of no.childNodes) andar(filho, fixo || no.contentEditable === "false");
      if (bloco) quebra();
    }
  };
  andar(raiz, false);
  return { texto: saida, partes };
}

const lerTexto = (el) => (ehCampoSimples(el) ? el.value : mapear(el).texto);

function selecionar(el, inicio, fim) {
  if (ehCampoSimples(el)) { el.setSelectionRange(inicio, fim); return true; }
  const { partes } = mapear(el);
  const a = partes.find((p) => p.inicio <= inicio && inicio < p.fim) ?? partes.find((p) => p.fim === inicio);
  const b = inicio === fim ? a : partes.find((p) => p.inicio < fim && fim <= p.fim);
  if (!a?.no || !b?.no) return false;
  getSelection().setBaseAndExtent(a.no, inicio - a.inicio, b.no, fim - b.inicio);
  return true;
}

function lerCursor(el) {
  if (ehCampoSimples(el)) return el.selectionStart;
  const s = getSelection();
  const p = mapear(el).partes.find((x) => x.no && x.no === s.focusNode);
  return p ? p.inicio + s.focusOffset : null;
}

async function trocar(el, erro, sugestao) {
  const atual = lerTexto(el);
  const fim = erro.inicio + erro.original.length;
  if (atual.slice(erro.inicio, fim) !== erro.original) return false;
  const esperado = atual.slice(0, erro.inicio) + sugestao + atual.slice(fim);
  const { pular, remover, inserir } = trocaMinima(erro.original, sugestao);
  const de = erro.inicio + pular;

  if (!selecionar(el, de, de + remover)) return false;
  if (!ehCampoSimples(el)) await pausa(15);
  if (inserir) document.execCommand("insertText", false, inserir);
  else document.execCommand("delete");
  if (!ehCampoSimples(el)) await pausa(15);

  if (lerTexto(el) === esperado) return true;
  if (ehCampoSimples(el) && el.value === atual) {
    el.setRangeText(inserir, de, de + remover, "end");
    el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: inserir }));
    return el.value === esperado;
  }
  return false;
}

const hospedeiro = document.createElement("revisor-de-texto");
hospedeiro.style.cssText = "all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647";
const sombra = hospedeiro.attachShadow({ mode: "closed" });
const folha = new CSSStyleSheet();
folha.replaceSync(`
  :host { --fundo:#fff; --tinta:#1d2327; --suave:#5d6870; --linha:#dfe4e7; --marca:#0b6b5d; --sobre:#fff;
          --risco:#b3261e; --novo:#0b6b5d; --leve:#eef4f2; }
  @media (prefers-color-scheme: dark) {
    :host { --fundo:#1f2528; --tinta:#eef1f2; --suave:#a5b0b6; --linha:#394348; --marca:#5cc9b5; --sobre:#0d2521;
            --risco:#ff9a91; --novo:#6fd8c5; --leve:#2a3437; }
  }
  * { box-sizing:border-box; font:14px/1.45 system-ui, "Segoe UI", sans-serif; }
  [hidden] { display:none !important; }
  button { cursor:pointer; border:0; border-radius:6px; background:none; color:var(--tinta); padding:5px 9px; }
  button:focus-visible { outline:2px solid var(--marca); outline-offset:2px; }
  .abrir { position:fixed; min-width:28px; height:28px; padding:0 7px; border-radius:14px; background:var(--marca);
           color:var(--sobre); font-weight:600; font-size:13px; box-shadow:0 1px 4px #0005; }
  .painel { position:fixed; width:min(350px, calc(100vw - 16px)); max-height:min(440px, calc(100vh - 16px));
            display:flex; flex-direction:column; background:var(--fundo); color:var(--tinta);
            border:1px solid var(--linha); border-radius:10px; box-shadow:0 8px 28px #0004; overflow:hidden; }
  header { display:flex; align-items:center; gap:8px; padding:8px 8px 8px 14px; border-bottom:1px solid var(--linha); }
  header strong { flex:1; font-weight:600; }
  .tudo { background:var(--marca); color:var(--sobre); font-weight:600; }
  .aviso { padding:14px; color:var(--suave); }
  .aviso button { display:block; margin-top:10px; background:var(--leve); }
  ul { list-style:none; margin:0; padding:0; overflow:auto; overscroll-behavior:contain; }
  li { padding:11px 14px; border-bottom:1px solid var(--linha); }
  li:last-child { border:0; }
  p { margin:0; overflow-wrap:anywhere; white-space:pre-wrap; }
  del { color:var(--risco); }
  ins { color:var(--novo); font-weight:600; text-decoration:none; }
  .motivo { margin-top:3px; font-size:12.5px; color:var(--suave); }
  .conferir { padding:1px 6px; border:1px solid var(--linha); border-radius:4px; color:var(--suave); font-size:12px; }
  .acoes { display:flex; flex-wrap:wrap; gap:5px; margin-top:8px; }
  .sugestao { background:var(--leve); color:var(--novo); font-weight:600; white-space:pre-wrap; }
  .menor { font-size:12.5px; color:var(--suave); }
`);
sombra.adoptedStyleSheets = [folha];

function criar(tag, props = {}, ...filhos) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...filhos);
  return el;
}
const botao = (rotulo, classe, acao) => {
  const b = criar("button", { type: "button", className: classe, textContent: rotulo });
  b.addEventListener("click", (e) => { if (e.isTrusted) acao(); });
  return b;
};

const abrir = botao("✓", "abrir", () => revisar());
abrir.title = "Revisar texto";
abrir.setAttribute("aria-label", "Revisar texto");
abrir.hidden = true;
const painel = criar("section", { className: "painel", hidden: true });
painel.setAttribute("role", "dialog");
painel.setAttribute("aria-label", "Revisor de Texto");
sombra.append(abrir, painel);

sombra.addEventListener("mousedown", (e) => e.preventDefault());
for (const tipo of ["keydown", "keyup", "keypress"])
  sombra.addEventListener(tipo, (e) => {
    if (tipo === "keydown" && e.key === "Escape") fechar(true);
    e.stopPropagation();
  });

function posicionar() {
  if (!campo) return;
  if (!campo.isConnected) { largar(); return; }
  const r = campo.getBoundingClientRect();
  const visivel = r.width >= 120 && r.height >= 18 && r.bottom > 0 && r.top < innerHeight;
  abrir.hidden = !(visivel && config.botao && !bloqueado() && !(campo instanceof HTMLInputElement) && painel.hidden);
  const largura = abrir.offsetWidth || 28;
  const direita = Math.min(r.right, innerWidth);
  const topo = r.height >= 64 ? Math.min(r.bottom, innerHeight) - 36 : r.top - 32;
  abrir.style.left = `${Math.max(4, direita - largura - 10)}px`;
  abrir.style.top = `${Math.max(4, topo)}px`;

  if (painel.hidden) return;
  const p = painel.getBoundingClientRect();
  let y = r.bottom + 6;
  if (y + p.height > innerHeight - 8) y = r.top - p.height - 6;
  if (y < 8) y = innerHeight - p.height - 8;
  painel.style.top = `${Math.max(8, y)}px`;
  painel.style.left = `${Math.max(8, Math.min(direita, innerWidth - 8) - p.width)}px`;
}

function mostrarBotao(rotulo) {
  abrir.textContent = rotulo;
  posicionar();
}

function mostrarPainel(titulo, ...conteudo) {
  const fecharBtn = botao("✕", "", () => fechar(true));
  fecharBtn.setAttribute("aria-label", "Fechar");
  const tituloEl = criar("strong", { textContent: titulo });
  tituloEl.setAttribute("role", "status");
  const topo = criar("header", {}, tituloEl);
  const seguros = erros.filter((e) => e.confiavel).length;
  if (seguros && conteudo[0]?.tagName === "UL") {
    const duvidosos = erros.some((e) => !e.confiavel && e.sugestoes.length);
    topo.append(botao(duvidosos ? `Corrigir ${seguros}` : "Corrigir tudo", "tudo", corrigirTudo));
  }
  topo.append(fecharBtn);
  painel.replaceChildren(topo, ...conteudo);
  painel.hidden = false;
  posicionar();
}

function mostrarAviso(titulo, mensagem, comRepetir) {
  const aviso = criar("div", { className: "aviso", textContent: mensagem });
  if (comRepetir) aviso.append(botao("Revisar de novo", "", () => revisar()));
  mostrarPainel(titulo, aviso);
}

function fechar(devolverFoco) {
  pedido++;
  painel.hidden = true;
  if (devolverFoco) campo?.focus();
  posicionar();
}

function item(erro) {
  const fim = erro.inicio + erro.original.length;
  const antes = texto.slice(Math.max(0, erro.inicio - 28), erro.inicio).split("\n").pop();
  const depois = texto.slice(fim, fim + 28).split("\n")[0];
  const frase = criar("p", {}, (erro.inicio > 28 ? "…" : "") + antes);
  if (erro.sugestoes.length)
    frase.append(criar("del", { textContent: erro.original }), " ", criar("ins", { textContent: erro.sugestoes[0] }));
  else frase.append(criar("del", { textContent: erro.original }));
  frase.append(depois + (fim + 28 < texto.length ? "…" : ""));

  const acoes = criar("div", { className: "acoes" });
  for (const s of erro.sugestoes)
    acoes.append(botao(s.trim() ? s : s ? "espaço" : "Remover", "sugestao", () => corrigir([[erro, s]])));
  acoes.append(botao("Ignorar", "menor", () => {
    ignorados.add(erro.original + "|" + erro.mensagem);
    refiltrar();
  }));
  if (erro.ortografia && !/\s/.test(erro.original))
    acoes.append(botao("Adicionar ao dicionário", "menor", async () => {
      const { palavras } = await chrome.storage.local.get(PADROES);
      config.palavras = [...new Set([...palavras, erro.original.toLowerCase()])];
      refiltrar();
      await chrome.storage.local.set({ palavras: config.palavras });
    }));
  if (!erro.confiavel && erro.sugestoes.length)
    frase.prepend(criar("span", { className: "conferir", textContent: "Confira" }), " ");
  return criar("li", {}, frase, criar("p", { className: "motivo", textContent: erro.mensagem }), acoes);
}

function mostrarErros() {
  mostrarBotao(erros.length ? String(erros.length) : "✓");
  if (!erros.length) { mostrarAviso("Tudo certo", "Nenhum erro encontrado neste texto."); return; }
  mostrarPainel(erros.length === 1 ? "1 sugestão" : `${erros.length} sugestões`, criar("ul", {}, ...erros.map(item)));
}

const filtrar = (lista) => lista.filter((e) =>
  !ignorados.has(e.original + "|" + e.mensagem) &&
  !(e.ortografia && config.palavras.includes(e.original.toLowerCase())));

function refiltrar() {
  erros = filtrar(erros);
  mostrarErros();
}

async function revisar({ silencioso = false, focar = false } = {}) {
  if (!campo || ocupado) return;
  const alvo = campo;
  const enviado = lerTexto(alvo);
  const meu = ++pedido;
  if (!enviado.trim()) {
    erros = [];
    mostrarBotao("✓");
    if (!silencioso) mostrarAviso("Nada para revisar", "Escreva algo no campo e tente de novo.");
    return;
  }
  if (!silencioso) { erros = []; mostrarAviso("Revisando…", config.motor === "local"
    ? "Procurando erros no seu texto. Na primeira vez, o corretor leva alguns segundos para abrir."
    : "Procurando erros no seu texto."); }

  let resposta;
  try { resposta = await chrome.runtime.sendMessage({ tipo: "revisar", texto: enviado }); }
  catch { resposta = { falha: "A extensão foi atualizada. Recarregue esta página para continuar." }; }
  if (meu !== pedido || alvo !== campo) return;

  if (resposta.falha) {
    if (!silencioso) mostrarAviso("Não deu para revisar", resposta.falha, true);
    return;
  }
  texto = enviado;
  erros = filtrar(resposta.erros);
  if (silencioso) { mostrarBotao(erros.length ? String(erros.length) : "✓"); return; }
  mostrarErros();
  if (focar) painel.querySelector(".tudo, header button")?.focus();
}

async function corrigir(trocas) {
  if (ocupado || !campo) return;
  const alvo = campo;
  if (lerTexto(alvo) !== texto) { revisar(); return; }
  ocupado = true;
  let falhou = false;
  try {
    alvo.focus();
    let cursor = lerCursor(alvo);
    for (const [erro, sugestao] of [...trocas].sort((a, b) => b[0].inicio - a[0].inicio)) {
      if (!(await trocar(alvo, erro, sugestao))) { falhou = true; break; }
      const delta = sugestao.length - erro.original.length;
      const fim = erro.inicio + erro.original.length;
      if (cursor !== null && cursor >= fim) cursor += delta;
      else if (cursor !== null && cursor > erro.inicio) cursor = erro.inicio + sugestao.length;
      erros = erros.filter((e) => e !== erro)
        .map((e) => (e.inicio >= fim ? { ...e, inicio: e.inicio + delta } : e));
    }
    if (cursor !== null) selecionar(alvo, cursor, cursor);
    texto = lerTexto(alvo);
  } finally { ocupado = false; }
  if (campo !== alvo) return;
  if (falhou) mostrarAviso("Correção interrompida", "Este site não aceitou uma das trocas. Confira o texto antes de continuar.", true);
  else mostrarErros();
  return !falhou;
}

async function corrigirTudo() {
  const ok = await corrigir(erros.filter((e) => e.confiavel).map((e) => [e, e.sugestoes[0]]));
  if (ok) revisar();
}

function agendar() {
  clearTimeout(temporizador);
  if (config.automatico && !bloqueado() && campo && !(campo instanceof HTMLInputElement))
    temporizador = setTimeout(() => { if (painel.hidden) revisar({ silencioso: true }); }, 2500);
}

const observador = new ResizeObserver(posicionar);

function adotar(novo) {
  if (novo === campo) { posicionar(); return; }
  largar();
  campo = novo;
  observador.observe(campo);
  if (!hospedeiro.isConnected) document.documentElement.append(hospedeiro);
  mostrarBotao("✓");
}

function largar() {
  clearTimeout(temporizador);
  observador.disconnect();
  pedido++;
  campo = null;
  erros = [];
  abrir.hidden = painel.hidden = true;
}

document.addEventListener("focusin", (e) => {
  const alvo = e.composedPath()[0];
  if (alvo === hospedeiro) return;
  const novo = acharCampo(alvo);
  if (novo) adotar(novo);
  else if (painel.hidden) largar();
}, true);

document.addEventListener("focusout", () => {
  setTimeout(() => {
    if (campo && painel.hidden && !ocupado && document.hasFocus() &&
        document.activeElement !== hospedeiro && campoFocado() !== campo) largar();
  }, 150);
}, true);

document.addEventListener("input", (e) => {
  if (ocupado || !campo || !e.composedPath().includes(campo)) return;
  pedido++;
  erros = [];
  if (!painel.hidden) mostrarAviso("O texto mudou", "Revise de novo para ver as sugestões atuais.", true);
  mostrarBotao("✓");
  agendar();
}, true);

addEventListener("scroll", posicionar, { capture: true, passive: true });
addEventListener("resize", posicionar);

chrome.runtime.onMessage.addListener((msg, _origem, responder) => {
  if (msg.tipo === "site") { responder(siteAtual); return; }
  if (msg.tipo !== "atalho" || !document.hasFocus()) return;
  const alvo = campoFocado();
  if (!alvo) return;
  adotar(alvo);
  revisar({ focar: true });
});

chrome.storage.onChanged.addListener((mudancas, area) => {
  if (area !== "local") return;
  for (const [k, v] of Object.entries(mudancas)) config[k] = v.newValue ?? PADROES[k];
  posicionar();
  agendar();
});

chrome.storage.local.get(PADROES).then((c) => {
  config = c;
  const inicial = campoFocado();
  if (inicial) adotar(inicial);
});
