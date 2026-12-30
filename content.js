let config = { ...PADROES };
let campo = null;
let texto = "";
let erros = [];
let pedido = 0;
let ocupado = false;
let temporizador;
let vigia;
let revisando = false;
let marcas = [];
let ortografiaDoSite;
const ignorados = new Set();

const siteAtual = (() => {
  const origens = location.ancestorOrigins;
  try { return new URL(origens?.length ? origens[origens.length - 1] : location.href).hostname; }
  catch { return location.hostname; }
})();
const bloqueado = () => config.sitesBloqueados.includes(siteAtual);
const sublinha = () => config.sublinhar && config.motor === "local" && !bloqueado() &&
  campo && !(campo instanceof HTMLInputElement);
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
  .marcas { position:fixed; overflow:hidden; pointer-events:none; }
  .marcas path { fill:none; stroke:#d93025; stroke-width:1.4; }
  .marcas .duvida { stroke:#c77700; stroke-width:2; stroke-dasharray:2 3; }
  .espelho { position:fixed; visibility:hidden; pointer-events:none; }
  .cartao { position:fixed; max-width:min(320px, calc(100vw - 16px)); padding:10px 12px; background:var(--fundo);
            color:var(--tinta); border:1px solid var(--linha); border-radius:10px; box-shadow:0 8px 28px #0004; }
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
const SVG = "http://www.w3.org/2000/svg";
const camada = document.createElementNS(SVG, "svg");
camada.setAttribute("class", "marcas");
camada.setAttribute("aria-hidden", "true");
const espelho = criar("div", { className: "espelho", hidden: true });
const cartao = criar("section", { className: "cartao", hidden: true });
cartao.setAttribute("role", "dialog");
cartao.setAttribute("aria-label", "Correção");
sombra.append(espelho, camada, abrir, painel, cartao);

sombra.addEventListener("mousedown", (e) => e.preventDefault());
for (const tipo of ["keydown", "keyup", "keypress"])
  sombra.addEventListener(tipo, (e) => {
    if (tipo === "keydown" && e.key === "Escape") fechar(true);
    e.stopPropagation();
  });

const ESTILOS_DO_ESPELHO = ["direction", "fontFamily", "fontSize", "fontStyle", "fontVariant", "fontWeight",
  "fontStretch", "fontKerning", "fontFeatureSettings", "letterSpacing", "lineHeight", "tabSize", "textAlign", "textIndent",
  "textTransform", "wordSpacing", "wordBreak", "overflowWrap", "whiteSpace", "paddingTop", "paddingRight",
  "paddingBottom", "paddingLeft"];

function trechosDoCampo() {
  if (!ehCampoSimples(campo)) return mapear(campo).partes;
  const r = campo.getBoundingClientRect();
  if (Math.abs(r.width - campo.offsetWidth) > 1) return [];
  const estilo = getComputedStyle(campo);
  for (const nome of ESTILOS_DO_ESPELHO) espelho.style[nome] = estilo[nome];
  espelho.style.width = `${campo.clientWidth}px`;
  espelho.style.left = `${r.left + campo.clientLeft - campo.scrollLeft}px`;
  espelho.style.top = `${r.top + campo.clientTop - campo.scrollTop}px`;
  espelho.hidden = false;
  espelho.textContent = `${texto}\u200b`;
  return [{ no: espelho.firstChild, inicio: 0, fim: texto.length }];
}

function areaVisivel() {
  const r = campo.getBoundingClientRect();
  const area = { x: Math.max(0, r.left), y: Math.max(0, r.top), dir: Math.min(innerWidth, r.right), base: Math.min(innerHeight, r.bottom) };
  if (ehCampoSimples(campo)) {
    area.dir = Math.min(area.dir, r.left + campo.clientLeft + campo.clientWidth);
    area.base = Math.min(area.base, r.top + campo.clientTop + campo.clientHeight);
  }
  for (let el = campo; el && el !== document.body && el !== document.documentElement; el = el.parentElement ?? el.getRootNode().host) {
    if (el === campo && ehCampoSimples(campo)) continue;
    const { overflowX, overflowY } = getComputedStyle(el);
    if (overflowX === "visible" && overflowY === "visible") continue;
    const c = el.getBoundingClientRect();
    area.x = Math.max(area.x, c.left);
    area.y = Math.max(area.y, c.top);
    area.dir = Math.min(area.dir, c.right);
    area.base = Math.min(area.base, c.bottom);
  }
  return area;
}

function ondular(x, y, largura) {
  let d = `M${x} ${y}`;
  for (let i = 1; i * 2.5 <= largura; i++) d += ` L${x + i * 2.5} ${y - (i % 2) * 2.5}`;
  return d;
}

function ajustarOrtografiaDoSite() {
  if (!campo) return;
  if (sublinha() && ortografiaDoSite === undefined) {
    ortografiaDoSite = campo.getAttribute("spellcheck");
    campo.setAttribute("spellcheck", "false");
  } else if (!sublinha() && ortografiaDoSite !== undefined) devolverOrtografia();
}

function devolverOrtografia() {
  if (ortografiaDoSite === undefined) return;
  if (ortografiaDoSite === null) campo.removeAttribute("spellcheck");
  else campo.setAttribute("spellcheck", ortografiaDoSite);
  ortografiaDoSite = undefined;
}

function apagarMarcas() {
  marcas = [];
  camada.replaceChildren();
  espelho.hidden = true;
}

function acompanharTexto() {
  const novo = lerTexto(campo);
  if (novo === texto) return;
  const limite = Math.min(novo.length, texto.length);
  let inicio = 0;
  while (inicio < limite && novo[inicio] === texto[inicio]) inicio++;
  let sobra = 0;
  while (sobra < limite - inicio && novo.at(-1 - sobra) === texto.at(-1 - sobra)) sobra++;
  const fim = texto.length - sobra;
  const delta = novo.length - texto.length;
  erros = erros.flatMap((e) => {
    if (e.inicio + e.original.length < inicio) return [e];
    return e.inicio > fim ? [{ ...e, inicio: e.inicio + delta }] : [];
  });
  texto = novo;
  pedido++;
  cartao.hidden = true;
  abrir.textContent = erros.length ? String(erros.length) : "✓";
  agendar();
}

function desenhar() {
  if (ocupado) return;
  if (!sublinha() || !erros.length || !painel.hidden) { apagarMarcas(); return; }
  acompanharTexto();
  marcas = [];
  const area = areaVisivel();
  if (area.dir <= area.x || area.base <= area.y) { apagarMarcas(); return; }
  const trechos = trechosDoCampo();
  const riscos = [];
  for (const erro of erros) {
    const fim = erro.inicio + erro.original.length;
    for (const t of trechos) {
      if (!t.no || t.fim <= erro.inicio || t.inicio >= fim) continue;
      const faixa = document.createRange();
      faixa.setStart(t.no, Math.max(erro.inicio, t.inicio) - t.inicio);
      faixa.setEnd(t.no, Math.min(fim, t.fim) - t.inicio);
      for (const r of faixa.getClientRects()) {
        if (!r.width || r.bottom < area.y || r.top > area.base || r.right < area.x || r.left > area.dir) continue;
        marcas.push({ erro, r });
        const risco = document.createElementNS(SVG, "path");
        const x = r.left - area.x;
        const y = r.bottom - area.y - 1;
        const largura = Math.max(5, r.width);
        risco.setAttribute("d", erro.confiavel ? ondular(x, y, largura) : `M${x} ${y - 1} h${largura}`);
        if (!erro.confiavel) risco.setAttribute("class", "duvida");
        riscos.push(risco);
      }
    }
  }
  espelho.hidden = true;
  camada.style.left = `${area.x}px`;
  camada.style.top = `${area.y}px`;
  camada.style.width = `${area.dir - area.x}px`;
  camada.style.height = `${area.base - area.y}px`;
  camada.replaceChildren(...riscos);
}

function abrirCartao({ erro, r }) {
  cartao.replaceChildren(criar("p", { className: "motivo", textContent: erro.mensagem }), acoesDe(erro, true));
  cartao.hidden = false;
  const c = cartao.getBoundingClientRect();
  const abaixo = r.bottom + 6;
  cartao.style.top = `${Math.max(8, abaixo + c.height > innerHeight - 8 ? r.top - c.height - 6 : abaixo)}px`;
  cartao.style.left = `${Math.max(8, Math.min(r.left, innerWidth - c.width - 8))}px`;
}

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
  desenhar();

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
  cartao.hidden = true;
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

  if (!erro.confiavel && erro.sugestoes.length)
    frase.prepend(criar("span", { className: "conferir", textContent: "Confira" }), " ");
  return criar("li", {}, frase, criar("p", { className: "motivo", textContent: erro.mensagem }), acoesDe(erro));
}

function acoesDe(erro, discreto) {
  const acoes = criar("div", { className: "acoes" });
  for (const s of erro.sugestoes)
    acoes.append(botao(s.trim() ? s : s ? "espaço" : "Remover", "sugestao", () => corrigir([[erro, s]], discreto)));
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
  return acoes;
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
  cartao.hidden = true;
  if (painel.hidden) mostrarBotao(erros.length ? String(erros.length) : "✓");
  else mostrarErros();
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
  revisando = true;
  try { resposta = await chrome.runtime.sendMessage({ tipo: "revisar", texto: enviado }); }
  catch { resposta = { falha: "A extensão foi atualizada. Recarregue esta página para continuar." }; }
  finally { revisando = false; }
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

async function corrigir(trocas, discreto) {
  if (ocupado || !campo) return;
  const alvo = campo;
  if (lerTexto(alvo) !== texto) { revisar({ silencioso: discreto }); return; }
  pedido++;
  cartao.hidden = true;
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
  else if (discreto) { mostrarBotao(erros.length ? String(erros.length) : "✓"); agendar(); }
  else mostrarErros();
  return !falhou;
}

async function corrigirTudo() {
  const ok = await corrigir(erros.filter((e) => e.confiavel).map((e) => [e, e.sugestoes[0]]));
  if (ok) revisar();
}

function agendar() {
  clearTimeout(temporizador);
  if (sublinha() || (config.automatico && !bloqueado() && campo && !(campo instanceof HTMLInputElement)))
    temporizador = setTimeout(() => {
      if (revisando || !cartao.hidden) agendar();
      else if (painel.hidden) revisar({ silencioso: true });
    }, sublinha() ? 1200 : 2500);
}

const observador = new ResizeObserver(posicionar);

function adotar(novo) {
  if (novo === campo) { posicionar(); return; }
  largar();
  campo = novo;
  observador.observe(campo);
  if (!hospedeiro.isConnected) document.documentElement.append(hospedeiro);
  mostrarBotao("✓");
  vigia = setInterval(() => { if (marcas.length || (sublinha() && erros.length)) posicionar(); }, 300);
  ajustarOrtografiaDoSite();
  if (sublinha()) agendar();
}

function largar() {
  clearTimeout(temporizador);
  clearInterval(vigia);
  apagarMarcas();
  cartao.hidden = true;
  devolverOrtografia();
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
  if (sublinha() && painel.hidden) {
    if (erros.length) acompanharTexto();
    pedido++;
    posicionar();
    agendar();
    return;
  }
  pedido++;
  erros = [];
  if (!painel.hidden) mostrarAviso("O texto mudou", "Revise de novo para ver as sugestões atuais.", true);
  mostrarBotao("✓");
  agendar();
}, true);

document.addEventListener("mouseup", (e) => {
  if (!e.isTrusted || e.button !== 0 || e.composedPath()[0] === hospedeiro) return;
  cartao.hidden = true;
  if (!marcas.length || !campo || !e.composedPath().includes(campo)) return;
  if (ehCampoSimples(campo) ? campo.selectionStart !== campo.selectionEnd : !getSelection().isCollapsed) return;
  const alvo = marcas.find(({ r }) =>
    e.clientX >= r.left - 3 && e.clientX <= r.right + 3 && e.clientY >= r.top - 2 && e.clientY <= r.bottom + 3);
  if (alvo) abrirCartao(alvo);
}, true);

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || cartao.hidden) return;
  cartao.hidden = true;
  e.preventDefault();
  e.stopImmediatePropagation();
}, true);

addEventListener("scroll", () => { cartao.hidden = true; posicionar(); }, { capture: true, passive: true });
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
  if (!sublinha()) cartao.hidden = true;
  ajustarOrtografiaDoSite();
  posicionar();
  agendar();
});

chrome.storage.local.get(PADROES).then((c) => {
  config = c;
  const inicial = campoFocado();
  if (inicial) adotar(inicial);
});
