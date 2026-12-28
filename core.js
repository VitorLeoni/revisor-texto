const PADROES = { motor: "local", idioma: "pt-BR", automatico: false, botao: true, sitesBloqueados: [], palavras: [] };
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
