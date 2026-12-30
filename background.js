importScripts("core.js");

const API = "https://api.languagetool.org/v2/check";

const PROGRAMA = "com.revisor.texto";
let porta = null;
let proximoId = 0;
const pendentes = new Map();

function conectar() {
  if (porta) return porta;
  const nova = chrome.runtime.connectNative(PROGRAMA);
  porta = nova;
  nova.onMessage.addListener((r) => {
    const espera = pendentes.get(r.id);
    pendentes.delete(r.id);
    if (!espera) return;
    if (r.dados) espera.resolver(r.dados);
    else espera.rejeitar(new Error("O corretor local não conseguiu revisar este texto."));
  });
  nova.onDisconnect.addListener(() => {
    const motivo = chrome.runtime.lastError?.message ?? "";
    if (porta === nova) porta = null;
    const ausente = /not found|forbidden/i.test(motivo);
    for (const [id, espera] of pendentes) {
      if (espera.porta !== nova) continue;
      pendentes.delete(id);
      espera.rejeitar(Object.assign(new Error(ausente
        ? "O corretor local não está instalado. Dê dois cliques em instalar.cmd, na pasta da extensão, ou escolha o servidor público no ícone da extensão."
        : "O corretor local fechou antes de responder. Tente de novo."), { fechou: !ausente }));
    }
  });
  return nova;
}

function pedirLocal(texto, idioma) {
  return new Promise((resolver, rejeitar) => {
    const id = ++proximoId;
    const p = conectar();
    const limite = setTimeout(() => {
      pendentes.delete(id);
      p.disconnect();
      if (porta === p) porta = null;
      rejeitar(new Error("O corretor local demorou demais para responder. Tente de novo."));
    }, 180000);
    pendentes.set(id, {
      porta: p,
      resolver: (dados) => { clearTimeout(limite); resolver(dados); },
      rejeitar: (erro) => { clearTimeout(limite); rejeitar(erro); },
    });
    p.postMessage({ id, texto, idioma });
  });
}

async function consultarLocal(texto, idioma) {
  try {
    return await pedirLocal(texto, idioma);
  } catch (erro) {
    if (!erro.fechou) throw erro;
    return pedirLocal(texto, idioma);
  }
}

async function consultarServidor(texto, idioma) {
  const corpo = new URLSearchParams({ text: texto, language: idioma, level: "picky" });
  if (idioma === "auto") corpo.set("preferredVariants", "pt-BR,en-US");
  let r;
  try {
    r = await fetch(API, { method: "POST", body: corpo, credentials: "omit", signal: AbortSignal.timeout(20000) });
  } catch {
    throw new Error("Não foi possível falar com o corretor. Verifique sua internet e tente de novo.");
  }
  if (r.status === 429) throw new Error("Limite gratuito atingido. Espere um minuto e tente de novo.");
  if (!r.ok) throw new Error(`O corretor não conseguiu responder agora (erro ${r.status}).`);
  return r.json();
}

async function revisar(texto) {
  if (texto.length > LIMITE_TEXTO)
    throw new Error(`Texto longo demais. O limite é de ${LIMITE_TEXTO.toLocaleString("pt-BR")} caracteres.`);
  const { idioma, motor } = await chrome.storage.local.get(PADROES);
  const consultar = motor === "local" ? consultarLocal : consultarServidor;
  const erros = [];
  let portugues = idioma.startsWith("pt");
  for (const bloco of dividirTexto(texto)) {
    if (!bloco.texto.trim()) continue;
    const dados = await consultar(bloco.texto, idioma);
    if (dados.language.code.startsWith("pt")) portugues = true;
    for (const m of dados.matches) {
      const original = bloco.texto.substr(m.offset, m.length);
      erros.push({
        inicio: bloco.inicio + m.offset,
        original,
        sugestoes: ordenarSugestoes(original, m.replacements.slice(0, 4).map((s) => s.value)),
        mensagem: m.message,
        ortografia: m.rule.issueType === "misspelling",
        regra: m.rule.id,
        tipo: m.rule.issueType,
      });
    }
  }
  return semSobreposicao(portugues ? [...regrasDeEspaco(texto), ...erros, ...regrasLocais(texto)] : erros)
    .map((e) => ({ ...e, confiavel: confiavel(e, texto) }));
}

chrome.runtime.onMessage.addListener((msg, _origem, responder) => {
  if (msg.tipo !== "revisar") return;
  revisar(msg.texto).then(
    (erros) => responder({ erros }),
    (e) => responder({ falha: e.message })
  );
  return true;
});

chrome.commands.onCommand.addListener(async (comando, aba) => {
  if (comando !== "revisar" || !aba?.id) return;
  chrome.tabs.sendMessage(aba.id, { tipo: "atalho" }).catch(() => {});
});

async function abrirCorretor() {
  const { motor, abrirJunto, idioma } = await chrome.storage.local.get(PADROES);
  if (motor !== "local" || !abrirJunto || porta) return;
  await pedirLocal("Eu nao sei se voce vem. Voce nao sabe ,mas eu sei.", idioma).catch(() => {});
}

chrome.runtime.onStartup.addListener(abrirCorretor);
chrome.runtime.onInstalled.addListener(abrirCorretor);
chrome.windows.onCreated.addListener(abrirCorretor);

chrome.storage.onChanged.addListener((mudancas, area) => {
  if (area !== "local") return;
  if (mudancas.motor?.newValue === "servidor") {
    porta?.disconnect();
    porta = null;
  } else if (mudancas.motor || mudancas.abrirJunto) abrirCorretor();
});

chrome.windows.onRemoved.addListener(async () => {
  if ((await chrome.windows.getAll()).length) return;
  porta?.disconnect();
  porta = null;
});
