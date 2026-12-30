const PADROES = { motor: "local", abrirJunto: true, idioma: "pt-BR", automatico: false, sublinhar: false, botao: true, sitesBloqueados: [], palavras: [] };
const LIMITE_TEXTO = 40000;

function dividirTexto(texto, max = 9000) {
  const blocos = [];
  let inicio = 0;
  while (inicio < texto.length) {
    let fim = Math.min(inicio + max, texto.length);
    if (fim < texto.length) {
      const trecho = texto.slice(inicio, fim);
      const corte = [trecho.lastIndexOf("\n"), trecho.lastIndexOf(". ") + 1, trecho.lastIndexOf(" ")]
        .find((i) => i > max / 2);
      if (corte) fim = inicio + corte + 1;
    }
    blocos.push({ inicio, texto: texto.slice(inicio, fim) });
    inicio = fim;
  }
  return blocos;
}

function regrasDeEspaco(texto) {
  const erros = [];
  const add = (inicio, original, sugestao, mensagem) =>
    erros.push({ inicio, original, sugestoes: [sugestao], mensagem, ortografia: false });
  for (const m of texto.matchAll(/(?<=[\p{L}\p{N}]) +([,?!]+)(?=(\p{L})|\s|$)/gu))
    add(m.index, m[0], m[1] + (m[2] ? " " : ""), "Não use espaço antes deste sinal, só depois.");
  for (const m of texto.matchAll(/(?<=\p{L}),(?=\p{L})/gu))
    add(m.index, ",", ", ", "Falta um espaço depois da vírgula.");
  for (const m of texto.matchAll(/(?<![\p{L}\p{N}])(a)manha(?![\p{L}\p{N}])/giu))
    if (m[0] !== m[0].toUpperCase()) add(m.index, m[0], m[1] + "manhã", "A palavra “amanhã” leva til.");
  return erros;
}

function ordenarSugestoes(original, sugestoes) {
  const artigo = original.match(/^\p{L}+s (?=\p{L}+$)/u)?.[0];
  const i = artigo ? sugestoes.findIndex((s) => s.startsWith(artigo)) : -1;
  return i > 0 ? [sugestoes[i], ...sugestoes.filter((_, j) => j !== i)] : sugestoes;
}

function regrasLocais(texto) {
  const erros = [];
  const add = (inicio, original, sugestao, mensagem) =>
    erros.push({ inicio, original, sugestoes: [sugestao], mensagem, ortografia: false });

  for (const m of texto.matchAll(/(?<![\p{L}\p{N}])(p)orem(?![\p{L}\p{N}])/giu))
    add(m.index, m[0], m[1] + "orém", "A conjunção “porém” leva acento.");

  const saudacao = /(?<![\p{L}\p{N}])(oi|olá|obrigado|obrigada|bom dia|boa tarde|boa noite) (?=\p{Lu}\p{Ll})/giu;
  for (const m of texto.matchAll(saudacao))
    add(m.index, m[1], m[1] + ",", "Use vírgula para separar o nome de quem você está chamando.");

  const comeco = texto.match(/^[^\p{L}\p{N}@#/]*(\p{Ll}[\p{L}]*)(?=[\s,.!?]|$)/u);
  if (comeco) {
    const palavra = comeco[1];
    add(comeco[0].length - palavra.length, palavra, palavra[0].toUpperCase() + palavra.slice(1),
      "Comece a frase com letra maiúscula.");
  }
  return erros;
}

const semAcento = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function umaLetraDeDiferenca(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const restoA = a.slice(i);
  const restoB = b.slice(i);
  return restoA.slice(1) === restoB.slice(1) || restoA.slice(1) === restoB || restoA === restoB.slice(1) ||
    (restoA[0] === restoB[1] && restoA[1] === restoB[0] && restoA.slice(2) === restoB.slice(2));
}

const PERGUNTA = /^[^\p{L}]*(quem|qual|quais|quando|onde|aonde|como|quanto|quantos|quantas|por ?que|o que|cadê|será)(?!\p{L})/iu;

function confiavel(erro, texto) {
  const { original, regra, tipo } = erro;
  const sugestao = erro.sugestoes[0];
  if (sugestao === undefined) return false;
  if (!regra) return true;
  if (tipo === "style") return false;

  const antes = texto.slice(0, erro.inicio);
  if (regra === "PUNCTUATION_PARAGRAPH_END")
    return !PERGUNTA.test(antes.split(/[.!?…\n]/).pop() + original);

  if (tipo === "grammar" && erro.sugestoes.length > 1)
    return sugestao.split(" ")[0] === original.split(" ")[0];

  if (!erro.ortografia) return true;
  if (original.toLowerCase() === sugestao.toLowerCase()) return true;

  const gritado = texto === texto.toUpperCase();
  const soAcento = semAcento(original) === semAcento(sugestao);
  if (!gritado && /^\p{Lu}/u.test(original)) {
    const comecoDeFrase = /(^|[.!?…\n])[^\p{L}\p{N}]*$/u.test(antes);
    return comecoDeFrase && (soAcento || !regra.startsWith("MORFOLOGIK"));
  }
  if (soAcento || !regra.startsWith("MORFOLOGIK")) return true;
  return original.length >= 5 && umaLetraDeDiferenca(original.toLowerCase(), sugestao.toLowerCase());
}

const limparPalavras = (texto) =>
  [...new Set(texto.toLowerCase().split(/\r?\n/).map((p) => p.trim()).filter(Boolean))];

function semSobreposicao(erros) {
  const aceitos = [];
  for (const e of erros) {
    const fim = e.inicio + e.original.length;
    if (!aceitos.some((a) => e.inicio < a.inicio + a.original.length && a.inicio < fim)) aceitos.push(e);
  }
  return aceitos.sort((a, b) => a.inicio - b.inicio);
}

function trocaMinima(original, novo) {
  const max = Math.min(original.length, novo.length);
  let a = 0;
  while (a < max && original[a] === novo[a]) a++;
  if (a && /[\uD800-\uDBFF]/.test(original[a - 1])) a--;
  let b = 0;
  while (b < max - a && original[original.length - 1 - b] === novo[novo.length - 1 - b]) b++;
  if (b && /[\uDC00-\uDFFF]/.test(original[original.length - b])) b--;
  return { pular: a, remover: original.length - a - b, inserir: novo.slice(a, novo.length - b) };
}
