// Tela do Evolt PDF. As operações no arquivo ficam em motor.js, dentro de um worker.
const $ = (s) => document.querySelector(s)
const el = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e }
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const CORES = [[0.1, 0.1, 0.1], [0.8, 0.1, 0.1], [0.05, 0.35, 0.8], [0.1, 0.5, 0.2]], MARCA = [[1, 0.87, 0.2], [0.55, 0.9, 0.5], [0.5, 0.8, 1], [1, 0.65, 0.75]]
const css = (c) => `rgb(${(c.length === 1 ? [c[0], c[0], c[0]] : c.slice(0, 3)).map((v) => Math.round(v * 255)).join()})`
const ICONES = {
	voltar: "M15 5l-7 7 7 7", desfazer: "M9 7L4 12l5 5M4 12h10a5 5 0 010 10", refazer: "M15 7l5 5-5 5M20 12H10a5 5 0 000 10",
	paginas: "M4 4h7v9H4zM13 4h7v9h-7zM4 16h7v4H4zM13 16h7v4h-7z", editar: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4", escrever: "M5 6V4h14v2M12 4v16M9 20h6", destacar: "M4 21h16M8 14l8-9 4 4-8 8H8z",
	desenhar: "M3 17c4-9 6-9 6-4s3 5 5 0 4-4 7-2", assinar: "M3 20h18M5 15c3-10 7-11 7-6S7 17 9 16s4-5 5-4 0 3 2 3 2-1 4-2", imagem: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01", nota: "M4 4h16v12H10l-5 4v-4H4z",
	girar: "M20 11a8 8 0 10-2 6M20 5v6h-6", antes: "M15 5l-7 7 7 7", depois: "M9 5l7 7-7 7", excluir: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13", extrair: "M12 15V4M8 8l4-4 4 4M5 14v6h14v-6", mais: "M12 5v14M5 12h14", branca: "M6 3h8l4 4v14H6zM14 3v4h4", dividir: "M4 4h16v6H4zM4 14h16v6H4z", metadados: "M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01", alca: "M5 8h14M5 12h14M5 16h14", fechar: "M7 7l10 10M17 7L7 17",
}
const icone = (n) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", ICONES[n]); s.append(p); return s }

// ---------- motor ----------
const motor = new Worker("motor.js", { type: "module" }), pendentes = new Map()
let seq = 0, avisarPronto, falharPronto
const pronto = new Promise((r, f) => { avisarPronto = r; falharPronto = f })
pronto.catch(() => { })
motor.onmessage = ({ data }) => {
	if (data.pronto) return avisarPronto()
	const p = pendentes.get(data.id); pendentes.delete(data.id)
	if (data.erro) p.f(Object.assign(new Error(data.erro), { previsto: data.previsto })); else p.r(data.ok)
}
motor.onerror = (e) => { falharPronto(new Error("O app não conseguiu carregar neste aparelho. Atualize o iOS e abra pelo Safari.")); for (const p of pendentes.values()) p.f(new Error("O app ficou sem memória. Feche e abra de novo; seu trabalho fica em “Continuar”.")); pendentes.clear(); console.error(e.message) }
async function pedir(acao, args) { await pronto; return new Promise((r, f) => { pendentes.set(++seq, { r, f }); motor.postMessage({ id: seq, acao, args }) }) }

let tempoRecado
function recado(t) { const r = $("#recado"); r.textContent = t; r.hidden = false; clearTimeout(tempoRecado); tempoRecado = setTimeout(() => { r.hidden = true }, 2500 + t.length * 45) }
async function comEspera(f) {
	const t = setTimeout(() => { $("#espera").hidden = false }, 250)
	try { return await f() } catch (e) { if (e) recado(e.message) } finally { clearTimeout(t); $("#espera").hidden = true }
}

// ---------- folhas (diálogos) ----------
let fecharAtual = null
let folhaFixa = false // não fecha com um toque fora, para não perder a lista montada
function folha(montar, { cheia = false, fixa = false } = {}) {
	fecharAtual?.(null)
	return new Promise((r) => {
		const f = $("#folha"), volta = document.activeElement
		const fechar = (v) => { if (fecharAtual !== fechar) return; fecharAtual = null; $("#fundo").hidden = true; f.replaceChildren(); volta?.focus?.({ preventScroll: true }); r(v) }
		fecharAtual = fechar; folhaFixa = fixa
		f.className = cheia ? "cheia" : ""
		f.replaceChildren(...montar(fechar)); $("#fundo").hidden = false
		f.querySelector("[data-foco]")?.focus()
	})
}
$("#fundo").addEventListener("click", (e) => { if (e.target.id === "fundo" && !folhaFixa) fecharAtual?.(null) })
addEventListener("keydown", (e) => { if (e.key === "Escape") fecharAtual?.(null) })
const botao = (t, aoClicar, classe = "") => el("button", { className: "bt " + classe, textContent: t, onclick: aoClicar })
const confirmar = (titulo, texto, sim, classe = "sim") => folha((f) => [el("h2", { textContent: titulo }), el("p", { textContent: texto }), botao(sim, () => f(true), classe), botao("Cancelar", () => f(false))])
function perguntar(titulo, texto, valor = "", props = {}, sim = "OK") {
	return folha((f) => {
		const c = props.linhas ? el("textarea", { value: valor, rows: 4 }) : el("input", { value: valor, ...props, autocomplete: "off" })
		c.dataset.foco = ""; c.setAttribute("aria-label", titulo)
		c.onkeydown = (e) => { if (e.key === "Enter" && !props.linhas) f(c.value) }
		return [el("h2", { textContent: titulo }), ...(texto ? [el("p", { textContent: texto })] : []), c, botao(sim, () => f(c.value), "sim"), botao("Cancelar", () => f(null))]
	})
}

// ---------- guardar no aparelho ----------
const banco = new Promise((r, f) => { const q = indexedDB.open("evolt-pdf", 1); q.onupgradeneeded = () => q.result.createObjectStore("trabalho"); q.onsuccess = () => r(q.result); q.onerror = () => f(q.error) })
banco.catch(() => { })
async function loja(modo, f) { const t = (await banco).transaction("trabalho", modo), q = f(t.objectStore("trabalho")); return new Promise((r, x) => { t.oncomplete = () => r(q.result); t.onerror = t.onabort = () => x(t.error) }) }
let tempoGuardar, guardando = Promise.resolve()
function guardar(ja) {
	clearTimeout(tempoGuardar)
	const fazer = () => { guardando = guardando.then(async () => { try { const bytes = await pedir("bruto"); await loja("readwrite", (s) => s.put({ nome: doc.nome, bytes, enviado: doc.versao === enviada }, "atual")) } catch { recado("Não consegui guardar o rascunho no aparelho. Envie o PDF antes de fechar.") } }); return guardando }
	if (ja) return fazer()
	tempoGuardar = setTimeout(fazer, 1200)
}
async function mostrarContinuar() {
	let v; try { v = await loja("readonly", (s) => s.get("atual")) } catch { }
	const b = $("#continuar"); b.hidden = !v
	if (v) { b.lastElementChild.textContent = v.nome; b.onclick = () => abrir([{ tipo: "pdf", bytes: v.bytes }], v.nome, v.enviado) }
	return v
}

// ---------- abrir ----------
let doc = null, enviada = 0, avisouAssinado = false
const lerImagem = async (arq) => { const u = URL.createObjectURL(arq); try { const i = new Image(); i.src = u; await i.decode(); return i } catch { throw new Error(`Não consegui abrir a imagem “${arq.name}”.`) } finally { setTimeout(() => URL.revokeObjectURL(u), 5000) } }
async function telaDaImagem(img, lado) { const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight)), c = el("canvas", { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) }); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c }
const bytesDaTela = (c, tipo) => new Promise((r, f) => c.toBlob(async (b) => b ? r(new Uint8Array(await b.arrayBuffer())) : f(new Error("Faltou memória para a imagem.")), tipo, 0.88))
async function ler(arquivos) {
	const r = []
	for (const a of arquivos) {
		if (a.type === "application/pdf" || /\.pdf$/i.test(a.name)) r.push({ tipo: "pdf", bytes: new Uint8Array(await a.arrayBuffer()) })
		else if (a.type.startsWith("image/")) { const c = await telaDaImagem(await lerImagem(a), 2400), x = c.getContext("2d"); x.globalCompositeOperation = "destination-over"; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); r.push({ tipo: "foto", bytes: await bytesDaTela(c, "image/jpeg") }); c.width = 0 }
		else throw new Error(`“${a.name}” não é PDF nem foto.`)
	}
	return r
}
function escolher(tipos, varios) {
	return new Promise((r) => { const i = $("#arquivo"); i.accept = tipos; i.multiple = varios; i.value = ""; i.onchange = () => r([...i.files]); i.oncancel = () => r([]); i.click() })
}
// Repete o pedido enquanto o arquivo pedir senha.
async function comSenha(f, qual) {
	let s = ""
	for (; ;) try { return await comEsperaCrua(() => f(s)) } catch (e) {
		if (!/^(PEDE_SENHA|SENHA_ERRADA)$/.test(e.message)) throw e
		s = await perguntar("PDF com senha", e.message === "SENHA_ERRADA" ? "Senha incorreta. Tente de novo." : (qual ? `Digite a senha de “${qual}”.` : "Digite a senha deste arquivo."), "", { type: "password" }, "Abrir")
		if (!s) throw null
	}
}
async function comEsperaCrua(f) { const t = setTimeout(() => { $("#espera").hidden = false }, 250); try { return await f() } finally { clearTimeout(t); $("#espera").hidden = true } }
async function abrir(arquivos, nome, enviado = true) {
	try {
		doc = await comSenha((senha) => pedir("abrir", { arquivos, nome, senha }))
		enviada = enviado ? 0 : -1; avisouAssinado = false; zoom = 1
		$("#inicio").hidden = true; $("#editor").hidden = false
		modo(null); montarPaginas(); $("#rolagem").scrollTo(0, 0); atualizarTopo(); guardar()
		if (doc.travado) recado("Quem criou este PDF bloqueou alterações. Dá para ler e enviar.")
		return true
	} catch (e) { if (e) recado(e.message) }
}
const podeSubstituir = async () => { const v = await mostrarContinuar(); return !v || v.enviado || confirmar("Substituir o trabalho atual?", `“${v.nome}” tem mudanças que ainda não foram enviadas nem salvas. Elas serão perdidas.`, "Substituir", "mal") }
document.querySelectorAll("[data-abrir]").forEach((b) => b.onclick = async () => {
	const oque = b.dataset.abrir
	if (oque === "varios") return telaJuntar()
	const fotos = oque === "fotos", fs = await escolher(fotos ? "image/*" : "application/pdf,.pdf", fotos)
	if (!fs.length || !await podeSubstituir()) return
	const lidos = await comEspera(() => ler(fs))
	if (!lidos || !await abrir(lidos, fotos ? "Fotos.pdf" : fs[0].name, !fotos) || doc.travado) return
	if (oque === "dividir") telaDividir()
	if (oque === "metadados") telaMetadados()
})

// ---------- juntar ----------
const porNaTela = (c, r) => { c.width = r.w; c.height = r.h; c.getContext("2d").putImageData(new ImageData(r.px, r.w, r.h), 0, 0) }
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`
async function telaJuntar() {
	const itens = []
	const incluir = async () => {
		const falhas = []
		for (const a of await escolher("application/pdf,.pdf,image/*", true)) {
			try {
				const [arquivo] = await comEsperaCrua(() => ler([a])); let senha = ""
				const m = await comSenha((s) => { senha = s; return pedir("miniatura", { arquivo, lado: 260, senha: s }) }, a.name)
				itens.push({ ...arquivo, senha, nome: a.name, m })
			} catch (e) { if (e) falhas.push(/^“/.test(e.message) ? e.message : `“${a.name}”: ${e.message}`) } // sem mensagem: desistiu da senha
		}
		if (falhas.length) recado(falhas.join(" "))
	}
	await incluir()
	while (itens.length) {
		const saida = await folha((f) => {
			const lista = el("ul", { className: "arquivos" }), nota = el("p"), juntar = botao("Juntar", () => f("juntar"), "sim")
			const resumo = () => { nota.textContent = itens.length < 2 ? "Adicione mais um arquivo para juntar." : `${itens.length} arquivos, ${plural(itens.reduce((t, i) => t + i.m.total, 0), "página", "páginas")}. Arraste pela alça ☰ para mudar a ordem.`; juntar.disabled = itens.length < 2 }
			const acertar = () => { itens.sort((a, b) => a.li.compareDocumentPosition(b.li) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1); resumo() }
			for (const i of itens) {
				const c = el("canvas"); porNaTela(c, i.m)
				const alca = el("button", { className: "alca" }, icone("alca")), tirar = el("button", { className: "tirar", onclick: () => { itens.splice(itens.indexOf(i), 1); i.li.remove(); if (itens.length) resumo(); else f(null) } }, icone("fechar"))
				alca.setAttribute("aria-label", `Mover ${i.nome}. Use as setas para cima e para baixo.`); tirar.setAttribute("aria-label", `Tirar ${i.nome}`)
				const li = i.li = el("li", {}, el("div", { className: "capa" }, c), el("div", { className: "nome" }, el("b", { textContent: i.nome }), el("span", { textContent: i.tipo === "foto" ? "Foto" : plural(i.m.total, "página", "páginas") })), tirar, alca)
				alca.onkeydown = (e) => { const v = e.key === "ArrowUp" ? li.previousSibling : e.key === "ArrowDown" ? li.nextSibling : null; if (!v) return; e.preventDefault(); if (e.key === "ArrowUp") v.before(li); else v.after(li); acertar(); alca.focus() }
				alca.onpointerdown = (e) => {
					e.preventDefault(); alca.setPointerCapture(e.pointerId); li.classList.add("indo")
					// Mexe nas vizinhas, e não na linha arrastada, para ela não perder o dedo.
					alca.onpointermove = (m) => {
						const y = m.clientY, r = lista.getBoundingClientRect(), a = li.previousElementSibling, d = li.nextElementSibling, meio = (x) => { const q = x.getBoundingClientRect(); return q.top + q.height / 2 }
						if (y < r.top + 40) lista.scrollTop -= 10; else if (y > r.bottom - 40) lista.scrollTop += 10
						if (a && y < meio(a)) li.after(a); else if (d && y > meio(d)) li.before(d)
					}
					alca.onpointerup = alca.onpointercancel = () => { alca.onpointermove = alca.onpointerup = alca.onpointercancel = null; li.classList.remove("indo"); acertar() }
				}
				lista.append(li)
			}
			resumo()
			return [el("div", { className: "topo" }, el("h2", { textContent: "Juntar arquivos" }), el("button", { textContent: "Cancelar", onclick: () => f(null) })), lista, nota, botao("Adicionar arquivos", () => f("mais")), juntar]
		}, { cheia: true, fixa: true })
		if (saida === "mais") { await incluir(); continue }
		if (!saida) return
		if (!await podeSubstituir()) continue
		if (await abrir(itens.map(({ tipo, bytes, senha }) => ({ tipo, bytes, senha })), "Juntado.pdf", false)) recado("Arquivos juntados. Toque em Enviar para compartilhar ou salvar.")
		return
	}
}

// ---------- páginas na tela ----------
let zoom = 1
const rol = $("#rolagem"), pgs = $("#paginas")
let vistas = new Set(), desenhadas = new Map(), camadas = new Map(), fila = Promise.resolve()
const obs = new IntersectionObserver((es) => { for (const e of es) { const n = +e.target.dataset.n; if (e.isIntersecting) { vistas.add(n); desenhar(n) } else { vistas.delete(n); soltar(n) } } }, { root: rol, rootMargin: "60% 0px" })
const escala = (n) => (rol.clientWidth - 16) / doc.paginas[n][0] * zoom // cada página ocupa a largura da tela
const pg = (n) => pgs.children[n]
function medir() {
	doc.paginas.forEach(([w, h], n) => { const d = pg(n); if (d) { d.style.width = w * escala(n) + "px"; d.style.height = h * escala(n) + "px" } })
}
function montarPaginas() {
	obs.disconnect(); vistas.clear(); desenhadas.clear(); camadas.clear(); selecionada = null
	pgs.replaceChildren(...doc.paginas.map((_, n) => { const d = el("div", { className: "pg" }, el("canvas", { width: 1, height: 1 }), el("div", { className: "camada" })); d.dataset.n = n; d.setAttribute("aria-label", `Página ${n + 1}`); return d }))
	medir(); for (const d of pgs.children) obs.observe(d)
}
function soltar(n) { const c = pg(n)?.firstChild; if (c) { c.width = c.height = 1; desenhadas.delete(n) } }
async function desenhar(n, forcar) {
	const chave = `${doc.versao}/${escala(n).toFixed(3)}`
	if (!forcar && desenhadas.get(n) === chave) return
	desenhadas.set(n, chave)
	fila = fila.then(async () => {
		if (!vistas.has(n) || desenhadas.get(n) !== chave || !doc.paginas[n]) return
		const [w, h] = doc.paginas[n], e = Math.min(escala(n) * Math.min(devicePixelRatio, 3), Math.sqrt(11e6 / (w * h)))
		try {
			const r = await pedir("desenhar", { n, escala: e }), c = pg(n)?.firstChild
			if (!c || !vistas.has(n)) return
			c.width = r.w; c.height = r.h; c.getContext("2d").putImageData(new ImageData(r.px, r.w, r.h), 0, 0)
			await decorar(n)
		} catch (x) { desenhadas.delete(n); console.error(x) }
	})
	return fila
}
const lugar = (d, r, n) => { const k = escala(n); Object.assign(d.style, { left: r[0] * k + "px", top: r[1] * k + "px", width: (r[2] - r[0]) * k + "px", height: (r[3] - r[1]) * k + "px" }); return d }
// Marca o que dá para tocar: campos do formulário ou, no modo Editar, as linhas de texto.
async function decorar(n) {
	const c = pg(n).lastChild, editando = modoAtual === "editar"
	const itens = editando ? await pedir("linhas", { n }) : modoAtual ? [] : await pedir("campos", { n })
	camadas.set(n, itens)
	c.querySelectorAll(".ln,.cp").forEach((x) => x.remove())
	for (const i of itens) if (editando ? i.reta : !i.fixo) c.prepend(lugar(el("div", { className: editando ? "ln" : "cp" }), i.r, n))
	if (editando && !itens.length && n === atual()) recado("Esta página não tem texto editável. Se for uma folha escaneada, ela é uma foto: use Escrever para pôr texto por cima.")
}
const redesenhar = () => { medir(); for (const n of vistas) desenhar(n, true) }
function atual() { const m = rol.getBoundingClientRect(), y = m.top + m.height / 2; let i = [...pgs.children].findIndex((d) => d.getBoundingClientRect().bottom >= y); return i < 0 ? doc.paginas.length - 1 : i }

function atualizarTopo() {
	$("#nome").textContent = doc.nome; $("#desfazer").disabled = !doc.desfazer; $("#refazer").disabled = !doc.refazer
	for (const b of $("#ferramentas").children) b.disabled = doc.travado
}
async function aplicar(novo) { const estrutura = novo.paginas.length !== doc.paginas.length || novo.paginas.some((p, i) => p.join() !== doc.paginas[i].join()); doc = novo; atualizarTopo(); guardar(); if (estrutura) { montarPaginas() } else { redesenhar(); await fila } }
async function mudar(acao, args, { montar } = {}) {
	if (doc.assinado && !avisouAssinado) {
		if (!await confirmar("PDF assinado com certificado", "Se você alterar, a assinatura digital desta cópia perde a validade. O arquivo original não muda.", "Alterar mesmo assim", "mal")) return false
		avisouAssinado = true
	}
	const r = await comEspera(async () => { const e = await pedir(acao, args); await aplicar(e); if (montar) montarPaginas(); return true })
	return !!r
}
const passo = (a) => comEspera(async () => { await encerrarCaixa(false); selecionar(null); const y = rol.scrollTop; doc = await pedir(a); atualizarTopo(); guardar(); montarPaginas(); rol.scrollTop = y })
$("#desfazer").onclick = () => passo("desfazer"); $("#refazer").onclick = () => passo("refazer")
$("#voltar").onclick = async () => { await encerrarCaixa(true); await terminarTinta(); await guardar(true); modo(null); $("#editor").hidden = true; $("#inicio").hidden = false; mostrarContinuar() }
$("#nome").onclick = async () => { const v = await perguntar("Nome do arquivo", "", doc.nome.replace(/\.pdf$/i, "")); if (v?.trim()) { doc = await pedir("renomear", { nome: v.trim().replace(/[\\/:*?"<>|]/g, "-") + ".pdf" }); atualizarTopo(); guardar() } }

// ---------- zoom com dois dedos ----------
let pinca = null
const dois = (e) => { const [a, b] = e.touches; return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 } }
rol.addEventListener("touchstart", (e) => { if (e.touches.length === 2) { e.preventDefault(); cancelarTraco(); const p = dois(e), m = pgs.getBoundingClientRect(); pinca = { ...p, ox: p.x - m.left, oy: p.y - m.top, k: 1, px: p.x, py: p.y } } }, { passive: false })
rol.addEventListener("touchmove", (e) => {
	if (!pinca || e.touches.length !== 2) return
	e.preventDefault(); const p = dois(e)
	pinca.k = Math.min(5 / zoom, Math.max(1 / zoom, p.d / pinca.d)); pinca.px = p.x; pinca.py = p.y
	pgs.style.transform = `translate(${p.x - pinca.x + pinca.ox * (1 - pinca.k)}px,${p.y - pinca.y + pinca.oy * (1 - pinca.k)}px) scale(${pinca.k})`
}, { passive: false })
const fimPinca = (e) => { if (!pinca || e.touches.length > 1) return; const p = pinca; pinca = null; pgs.style.transform = ""; mudarZoom(zoom * p.k, p) }
rol.addEventListener("touchend", fimPinca); rol.addEventListener("touchcancel", fimPinca)
// O ponto entre os dedos continua no mesmo lugar da tela.
function mudarZoom(z, p) {
	const alvo = [...pgs.children].map((d) => ({ d, r: d.getBoundingClientRect() })).find(({ r }) => r.bottom >= p.y) ?? { d: pgs.lastChild, r: pgs.lastChild.getBoundingClientRect() }
	const fx = (p.x - alvo.r.left) / alvo.r.width, fy = (p.y - alvo.r.top) / alvo.r.height
	zoom = Math.min(5, Math.max(1, z)); medir()
	const r = alvo.d.getBoundingClientRect(); rol.scrollBy(r.left + fx * r.width - (p.px ?? p.x), r.top + fy * r.height - (p.py ?? p.y))
	if (selecionada) selecionar(selecionada); if (caixa) caixa.ajustar()
	redesenhar()
}
rol.addEventListener("wheel", (e) => { if (e.ctrlKey) { e.preventDefault(); mudarZoom(zoom * Math.exp(-e.deltaY / 200), { x: e.clientX, y: e.clientY }) } }, { passive: false })

// ---------- modos ----------
let modoAtual = null, marca = { tipo: "Highlight", cor: MARCA[0] }, pena = { cor: CORES[2], largura: 2.5 }, letra = { tamanho: 14, cor: CORES[0] }
const FERRAMENTAS = [["paginas", "Páginas"], ["editar", "Editar texto"], ["escrever", "Escrever"], ["assinar", "Assinar"], ["destacar", "Destacar"], ["desenhar", "Desenhar"], ["imagem", "Imagem"], ["nota", "Comentar"], ["dividir", "Dividir"], ["metadados", "Metadados"]]
$("#ferramentas").append(...FERRAMENTAS.map(([id, t]) => { const b = el("button", { onclick: () => ferramenta(id) }, icone(id), t); b.dataset.f = id; return b }))
for (const i of ["voltar", "desfazer", "refazer"]) $("#" + i).append(icone(i))
async function ferramenta(id) {
	await encerrarCaixa(true); await terminarTinta(); selecionar(null)
	if (id === "paginas") { modo(null); return telaPaginas() }
	if (id === "assinar") { modo(null); return telaAssinar() }
	if (id === "dividir") { modo(null); return telaDividir() }
	if (id === "metadados") { modo(null); return telaMetadados() }
	if (id === "imagem") { modo(null); const [f] = await escolher("image/*", false); if (f) comEspera(async () => porImagem(await telaDaImagem(await lerImagem(f), 1600))); return }
	modo(modoAtual === id ? null : id)
}
const opcao = (t, ativo, f, classe = "") => { const b = el("button", { className: classe, textContent: classe === "cor" ? "" : t, onclick: f }); b.setAttribute("aria-label", t); if (ativo != null) b.setAttribute("aria-pressed", ativo); return b }
const cores = (lista, atualCor, f) => lista.map((c, i) => { const b = opcao("Cor " + (i + 1), c.join() === atualCor.join(), () => f(c), "cor"); b.style.background = css(c); return b })
function opcoes(...itens) { const o = $("#opcoes"); o.replaceChildren(...itens); o.hidden = !itens.length }
function modo(m) {
	const antes = modoAtual; modoAtual = m
	document.body.classList.toggle("risca", m === "destacar" || m === "desenhar")
	for (const b of $("#ferramentas").children) b.setAttribute("aria-pressed", b.dataset.f === m)
	const dica = (t) => el("span", { className: "dica", textContent: t }), fim = opcao("Concluir", null, async () => { await encerrarCaixa(true); await terminarTinta(); modo(null) }, "ok")
	if (!m) opcoes()
	if (m === "editar") opcoes(dica("Toque na linha que quer mudar"), fim)
	if (m === "escrever") opcoes(dica("Toque onde quer escrever"), fim)
	if (m === "nota") opcoes(dica("Toque onde quer o comentário"), fim)
	if (m === "destacar") opcoes(...[["Highlight", "Marca-texto"], ["Underline", "Sublinhar"], ["StrikeOut", "Riscar"]].map(([t, n]) => opcao(n, marca.tipo === t, () => { marca.tipo = t; modo(m) })), ...cores(marca.tipo === "Highlight" ? MARCA : CORES, marca.cor, (c) => { marca.cor = c; modo(m) }), fim)
	if (m === "destacar" && !(marca.tipo === "Highlight" ? MARCA : CORES).includes(marca.cor)) { marca.cor = marca.tipo === "Highlight" ? MARCA[0] : CORES[1]; modo(m) }
	if (m === "desenhar") opcoes(...cores(CORES, pena.cor, async (c) => { await terminarTinta(); pena.cor = c; modo(m) }), ...[[1.2, "Fina"], [2.5, "Média"], [5, "Grossa"]].map(([w, n]) => opcao(n, pena.largura === w, async () => { await terminarTinta(); pena.largura = w; modo(m) })), fim)
	if (doc && antes !== m) for (const n of vistas) decorar(n).catch(() => { })
}
const ponto = (e) => { const d = e.target.closest(".pg"); if (!d) return null; const r = d.getBoundingClientRect(), k = escala(+d.dataset.n); return { n: +d.dataset.n, p: [(e.clientX - r.left) / k, (e.clientY - r.top) / k] } }
const dentro = (r, [x, y], f = 0) => x >= r[0] - f && x <= r[2] + f && y >= r[1] - f && y <= r[3] + f
const dist = (r, [x, y]) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - y, 0, y - r[3]))

pgs.addEventListener("click", async (e) => {
	if (e.target.closest(".caixa,.sel")) return
	const t = ponto(e)
	if (caixa) { await encerrarCaixa(true); if (modoAtual !== "editar") return }
	if (!t || doc.travado) return
	const folga = 8 / escala(t.n)
	if (modoAtual === "editar") {
		const ls = await pedir("linhas", { n: t.n }), i = ls.reduce((m, l, k) => l.reta && dist(l.r, t.p) <= folga && (m < 0 || dist(l.r, t.p) < dist(ls[m].r, t.p)) ? k : m, -1)
		if (i >= 0) editarLinha(t.n, i, ls[i])
	} else if (modoAtual === "escrever") novoTexto(t.n, t.p)
	else if (modoAtual === "nota") { const v = await perguntar("Comentário", "", "", { linhas: true }, "Salvar"); if (v?.trim()) { await mudar("nota", { n: t.n, p: t.p, texto: v.trim() }) } modo(null) }
	else if (!modoAtual) {
		const as = await pedir("anotacoes", { n: t.n }), a = as.findLast((x) => dentro(x.r, t.p, folga))
		if (a) return selecionar({ n: t.n, a })
		selecionar(null)
		const c = (await pedir("campos", { n: t.n })).find((x) => dentro(x.r, t.p, folga))
		if (c) preencherCampo(t.n, c)
	}
})

// ---------- caixa de texto na própria página ----------
let caixa = null
function abrirCaixa({ n, r, texto, tamanho, cor, familia = "Helvetica, Arial, sans-serif", negrito, italico, estilos, varias, tipo = "text", fixo, aoApagar, aoConfirmar }) {
	const c = el(varias ? "textarea" : "input", { className: "caixa", value: texto, autocapitalize: "sentences", spellcheck: false }); if (!varias) { c.type = tipo; c.autocomplete = "off" }
	c.setAttribute("aria-label", "Texto")
	const v = { tamanho, cor, negrito, italico }, reta = el("canvas").getContext("2d")
	const ajustar = () => {
		const k = escala(n), px = v.tamanho * k, ls = c.value.split("\n")
		c.style.font = `${v.italico ? "italic " : ""}${v.negrito ? "bold " : ""}${px}px/1.25 ${familia}`; c.style.color = css(v.cor); reta.font = c.style.font
		const larg = Math.max(...ls.map((l) => reta.measureText(l).width), (r[2] - r[0]) * k, px * 3) + px * 0.6
		Object.assign(c.style, { left: r[0] * k + "px", top: (varias ? r[1] * k : ((r[1] + r[3]) / 2) * k - px * 0.625) + "px", width: (fixo ? (r[2] - r[0]) * k : larg) + "px", height: (varias ? Math.max(ls.length * px * 1.25 + 4, fixo ? (r[3] - r[1]) * k : 0) : px * 1.25) + "px" })
	}
	const barra = () => opcoes(
		...(estilos ? [opcao("−", null, () => { v.tamanho = Math.max(4, Math.round(v.tamanho) - 1); ajustar(); barra() }), el("span", { className: "num", textContent: Math.round(v.tamanho) }), opcao("+", null, () => { v.tamanho = Math.min(120, Math.round(v.tamanho) + 1); ajustar(); barra() })] : [el("span", { className: "dica", textContent: "Preencha o campo" })]),
		...(estilos === "tudo" ? [opcao("B", !!v.negrito, () => { v.negrito = !v.negrito; ajustar(); barra() }), opcao("I", !!v.italico, () => { v.italico = !v.italico; ajustar(); barra() })] : []),
		...(estilos ? cores([...(CORES.some((x) => x.every((v, i) => Math.abs(v - cor[i]) < 0.15)) ? [] : [cor]), ...CORES], v.cor, (x) => { v.cor = x; ajustar(); barra() }) : []),
		...(aoApagar ? [opcao("Apagar", null, async () => { await encerrarCaixa(false); aoApagar() })] : []), opcao("Cancelar", null, () => encerrarCaixa(false)), opcao("OK", null, () => encerrarCaixa(true), "ok"))
	caixa = { c, ajustar, confirmar: () => aoConfirmar(c.value, v), mudou: () => c.value !== texto || v.tamanho !== tamanho || v.cor !== cor || !!v.negrito !== !!negrito || !!v.italico !== !!italico }
	c.oninput = ajustar
	c.onkeydown = (e) => { if (e.key === "Enter" && !varias) { e.preventDefault(); encerrarCaixa(true) } if (e.key === "Escape") encerrarCaixa(false) }
	pg(n).lastChild.append(c); ajustar(); barra(); c.focus({ preventScroll: true }); mostrarCaixa()
}
const mostrarCaixa = () => { if (!caixa) return; const r = caixa.c.getBoundingClientRect(), m = rol.getBoundingClientRect(); if (r.top < m.top + 20) rol.scrollBy(0, r.top - m.top - 60); else if (r.bottom > m.bottom - 20) rol.scrollBy(0, r.bottom - m.bottom + 60) }
async function encerrarCaixa(salvar) {
	const c = caixa; if (!c) return
	caixa = null; c.c.readOnly = true
	const manter = salvar && c.mudou()
	if (manter) await c.confirmar()
	c.c.remove(); modo(modoAtual)
}
function editarLinha(n, i, l) {
	const inicial = { tamanho: Math.round(l.tamanho * 10) / 10, cor: l.cor.length === 1 ? [l.cor[0], l.cor[0], l.cor[0]] : l.cor }
	const enviar = (texto, v) => mudar("trocar", { n, i, texto, tamanho: v.tamanho === inicial.tamanho ? l.tamanho : v.tamanho, cor: v.cor === inicial.cor ? l.cor : v.cor, negrito: v.negrito, italico: v.italico })
	abrirCaixa({ n, r: [l.x, l.r[1], l.r[2], l.r[3]], texto: l.texto, ...inicial, negrito: l.negrito, italico: l.italico, familia: l.mono ? "Courier, monospace" : l.serifa ? "Times New Roman, serif" : undefined, estilos: "tudo", aoConfirmar: enviar, aoApagar: () => enviar("", { ...inicial }) })
}
function novoTexto(n, p, a) {
	abrirCaixa({ n, r: a ? [a.r[0] + 2, a.r[1] + 2, a.r[0] + 2, a.r[1] + 2] : [p[0], p[1] - letra.tamanho * 0.6, p[0], p[1]], texto: a?.texto ?? "", tamanho: a?.tamanho ?? letra.tamanho, cor: a?.cor?.length === 3 ? a.cor : letra.cor, estilos: "simples", varias: true,
		aoApagar: a && (() => mudar("apagarAnotacao", { n, i: a.i })),
		aoConfirmar: async (t, v) => { Object.assign(letra, { tamanho: v.tamanho, cor: v.cor }); if (t.trim()) await mudar("texto", { n, i: a?.i, p: a ? [a.r[0], a.r[1]] : [p[0] - 2, p[1] - letra.tamanho * 0.6 - 2], texto: t.replace(/\s+$/, ""), tamanho: v.tamanho, cor: v.cor }) } })
}
async function preencherCampo(n, c) {
	if (c.tipo === "signature") return recado("Este campo é para assinatura com certificado digital, que é feita no Evolt PDF do computador.")
	if (c.fixo) return recado("Este campo é só para leitura.")
	if (c.tipo === "checkbox" || c.tipo === "radiobutton") return mudar("preencher", { n, i: c.i })
	if (c.opcoes.length) { const v = await folha((f) => [el("h2", { textContent: c.rotulo || "Escolha" }), ...c.opcoes.map((o) => botao(o, () => f(o), o === c.valor ? "sim" : "")), botao("Cancelar", () => f(null))]); if (v != null) mudar("preencher", { n, i: c.i, valor: v }); return }
	if (c.tipo !== "text") return
	const h = c.r[3] - c.r[1]
	abrirCaixa({ n, r: c.r, texto: c.valor, tamanho: c.linhas ? 11 : Math.min(16, h * 0.7), cor: CORES[0], varias: c.linhas, fixo: true, aoConfirmar: (valor) => mudar("preencher", { n, i: c.i, valor: c.max ? valor.slice(0, c.max) : valor }) })
}

// ---------- marca-texto e desenho ----------
let traco = null, tinta = null
const NS = "http://www.w3.org/2000/svg"
function cancelarTraco() { if (!traco) return; if (traco.linha) traco.linha.remove(); pgs.querySelectorAll(".mq").forEach((x) => x.remove()); traco = null }
pgs.addEventListener("pointerdown", (e) => {
	if (!e.isPrimary || (modoAtual !== "destacar" && modoAtual !== "desenhar")) return
	const t = ponto(e); if (!t) return
	traco = { ...t, id: e.pointerId, pts: [t.p], modo: modoAtual }
	if (modoAtual === "desenhar") {
		clearTimeout(tinta?.tempo)
		if (tinta && tinta.n !== t.n) terminarTinta()
		if (!tinta) { const s = document.createElementNS(NS, "svg"); s.classList.add("tinta"); s.setAttribute("viewBox", `0 0 ${doc.paginas[t.n][0]} ${doc.paginas[t.n][1]}`); pg(t.n).lastChild.append(s); tinta = { n: t.n, s, tracos: [], cor: pena.cor, largura: pena.largura } }
		const l = traco.linha = document.createElementNS(NS, "polyline"); for (const [k, v] of Object.entries({ fill: "none", stroke: css(pena.cor), "stroke-width": pena.largura, "stroke-linecap": "round", "stroke-linejoin": "round" })) l.setAttribute(k, v)
		tinta.s.append(l)
	}
})
addEventListener("pointermove", (e) => {
	if (!traco || e.pointerId !== traco.id) return
	const r = pg(traco.n).getBoundingClientRect(), k = escala(traco.n), p = [(e.clientX - r.left) / k, (e.clientY - r.top) / k]
	if (traco.linha) { const u = traco.pts.at(-1); if (Math.hypot(p[0] - u[0], p[1] - u[1]) > 0.7) { traco.pts.push(p); traco.linha.setAttribute("points", traco.pts.map((v) => v.join()).join(" ")) } } else { traco.fim = p; preverMarca(traco) }
})
async function preverMarca(t) {
	if (t.ocupado) return; t.ocupado = true
	const q = await pedir("selecao", { n: t.n, p: t.pts[0], q: t.fim }); t.ocupado = false
	if (traco !== t) return
	const c = pg(t.n).lastChild; c.querySelectorAll(".mq").forEach((x) => x.remove())
	for (const v of q) c.append(lugar(el("div", { className: "mq" }), [Math.min(v[0], v[2], v[4], v[6]), Math.min(v[1], v[3], v[5], v[7]), Math.max(v[0], v[2], v[4], v[6]), Math.max(v[1], v[3], v[5], v[7])], t.n))
}
addEventListener("pointerup", async (e) => {
	const t = traco; if (!t || e.pointerId !== t.id) return
	traco = null
	if (t.linha) { if (t.pts.length > 1) { tinta.tracos.push(t.pts); tinta.tempo = setTimeout(terminarTinta, 1500) } else t.linha.remove(); return }
	if (t.fim) { const quads = await pedir("selecao", { n: t.n, p: t.pts[0], q: t.fim }); if (quads.length) await mudar("marcar", { n: t.n, tipo: marca.tipo, quads, cor: marca.cor }); else recado("Arraste o dedo sobre um texto. Em folha escaneada, use Desenhar.") }
	pgs.querySelectorAll(".mq").forEach((x) => x.remove())
})
addEventListener("pointercancel", cancelarTraco)
async function terminarTinta() {
	const t = tinta; tinta = null; if (!t) return
	clearTimeout(t.tempo)
	if (t.tracos.length) await mudar("riscar", { n: t.n, tracos: t.tracos, cor: t.cor, largura: t.largura })
	t.s.remove()
}

// ---------- selecionar, mover e apagar ----------
let selecionada = null
const MOVEIS = ["Stamp", "FreeText", "Ink", "Text", "Square", "Circle"]
function selecionar(s) {
	pgs.querySelectorAll(".sel").forEach((x) => x.remove())
	const tinha = selecionada; selecionada = s
	if (!s) { if (tinha && !modoAtual) opcoes(); return }
	const { n, a } = s, movel = MOVEIS.includes(a.tipo), cresce = a.tipo === "Stamp" || a.tipo === "Ink", d = lugar(el("div", { className: "sel" }), a.r, n)
	let r = [...a.r]
	if (cresce) d.append(el("div", { className: "canto" }))
	if (movel) d.onpointerdown = (e) => {
		e.preventDefault(); e.stopPropagation(); d.setPointerCapture(e.pointerId)
		const canto = e.target.className === "canto", x0 = e.clientX, y0 = e.clientY, r0 = [...r], [pw, ph] = doc.paginas[n]
		d.onpointermove = (m) => {
			const dx = (m.clientX - x0) / escala(n), dy = (m.clientY - y0) / escala(n), w = r0[2] - r0[0], h = r0[3] - r0[1]
			if (canto) { const k = Math.max(12 / Math.min(w, h), Math.min((w + dx) / w, (pw - r0[0]) / w, (ph - r0[1]) / h)); r = [r0[0], r0[1], r0[0] + w * k, r0[1] + h * k] }
			else { const x = Math.min(Math.max(r0[0] + dx, 0), Math.max(0, pw - w)), y = Math.min(Math.max(r0[1] + dy, 0), Math.max(0, ph - h)); r = [x, y, x + w, y + h] }
			lugar(d, r, n)
		}
		d.onpointerup = d.onpointercancel = async () => {
			d.onpointermove = d.onpointerup = d.onpointercancel = null
			if (r.join() === r0.join()) return
			if (await mudar("moverAnotacao", { n, i: a.i, r })) { const novo = (await pedir("anotacoes", { n }))[a.i]; if (selecionada === s) selecionar(novo && { n, a: novo }) } else { r = r0; lugar(d, r, n) }
		}
	}
	pg(n).lastChild.append(d)
	const editar = a.tipo === "FreeText" ? () => { selecionar(null); novoTexto(n, null, a) } : a.tipo === "Text" ? async () => { const v = await perguntar("Comentário", "", a.texto, { linhas: true }, "Salvar"); if (v?.trim() && v !== a.texto) { selecionar(null); mudar("nota", { n, i: a.i, texto: v.trim() }) } } : null
	opcoes(el("span", { className: "dica", textContent: a.tipo === "Text" ? a.texto : movel ? (cresce ? "Arraste para mover; use o canto para o tamanho" : "Arraste para mover") : "Marcação" }), ...(editar ? [opcao(a.tipo === "Text" ? "Ver" : "Editar", null, editar)] : []), opcao("Apagar", null, async () => { selecionar(null); mudar("apagarAnotacao", { n, i: a.i }) }), opcao("OK", null, () => selecionar(null), "ok"))
}

// ---------- imagem e assinatura com o dedo ----------
async function porImagem(tela, largura = 0.4) {
	const n = atual(), [pw, ph, giro] = doc.paginas[n], k = Math.min(pw * largura / tela.width, ph * 0.5 / tela.height), w = tela.width * k, h = tela.height * k
	// centro do que está visível na página
	const d = pg(n).getBoundingClientRect(), m = rol.getBoundingClientRect(), meio = (a, b, c, e) => (Math.max(a, c) + Math.min(b, e)) / 2
	const x = Math.min(Math.max((meio(d.left, d.right, m.left, m.right) - d.left) / escala(n) - w / 2, 0), pw - w), y = Math.min(Math.max((meio(d.top, d.bottom, m.top, m.bottom) - d.top) / escala(n) - h / 2, 0), ph - h)
	let c = tela
	if (giro) { c = el("canvas", giro % 180 ? { width: tela.height, height: tela.width } : { width: tela.width, height: tela.height }); const g = c.getContext("2d"); g.translate(c.width / 2, c.height / 2); g.rotate(-giro * Math.PI / 180); g.drawImage(tela, -tela.width / 2, -tela.height / 2) }
	if (await mudar("imagem", { n, r: [x, y, x + w, y + h], bytes: await bytesDaTela(c, "image/png") })) selecionar({ n, a: (await pedir("anotacoes", { n })).at(-1) })
}
const GUARDADA = "assinatura"
const assinaturaGuardada = () => { try { return localStorage.getItem(GUARDADA) } catch { return null } }
async function telaAssinar() {
	const salva = assinaturaGuardada()
	const r = await folha((f) => {
		const c = el("canvas", { className: "papel" }), guarda = el("input", { type: "checkbox", checked: !!salva }); c.setAttribute("aria-label", "Área para assinar com o dedo")
		const tracos = []; let t = null
		const pintar = () => { const k = c.width / c.clientWidth, x = c.getContext("2d"); x.clearRect(0, 0, c.width, c.height); x.lineWidth = 2.6 * k; x.lineCap = x.lineJoin = "round"; x.strokeStyle = "#0b2a6b"; for (const l of tracos) { x.beginPath(); l.forEach(([a, b], i) => { const p = l[i - 1]; if (!p) x.moveTo(a * k, b * k); else x.quadraticCurveTo(p[0] * k, p[1] * k, (p[0] + a) / 2 * k, (p[1] + b) / 2 * k) }); x.lineTo(l.at(-1)[0] * k, l.at(-1)[1] * k); x.stroke() } }
		requestAnimationFrame(() => { c.width = c.clientWidth * 3; c.height = c.clientHeight * 3 })
		const p = (e) => { const b = c.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top] }
		c.onpointerdown = (e) => { if (!e.isPrimary) return; c.setPointerCapture(e.pointerId); tracos.push(t = [p(e)]); pintar() }
		c.onpointermove = (e) => { if (t) { t.push(p(e)); pintar() } }
		c.onpointerup = c.onpointercancel = () => { t = null }
		const usar = () => {
			if (!tracos.flat().length) return recado("Assine com o dedo no quadro branco.")
			const k = c.width / c.clientWidth, xs = tracos.flat().map((v) => v[0] * k), ys = tracos.flat().map((v) => v[1] * k), m = 10, x = Math.max(0, Math.min(...xs) - m), y = Math.max(0, Math.min(...ys) - m), w = Math.min(c.width, Math.max(...xs) + m) - x, h = Math.min(c.height, Math.max(...ys) + m) - y
			const s = el("canvas", { width: Math.ceil(w), height: Math.ceil(h) }); s.getContext("2d").drawImage(c, -x, -y)
			try { if (guarda.checked) localStorage.setItem(GUARDADA, s.toDataURL()); else localStorage.removeItem(GUARDADA) } catch { }
			f(s)
		}
		return [el("div", { className: "topo" }, el("h2", { textContent: "Assinar com o dedo" }), el("button", { textContent: "Limpar", onclick: () => { tracos.length = 0; pintar() } })), c, el("label", {}, guarda, "Guardar neste iPhone para usar de novo"),
			botao("Usar esta assinatura", usar, "sim"), ...(salva ? [botao("Usar a guardada", () => f(salva)), botao("Apagar a guardada", () => { localStorage.removeItem(GUARDADA); f(null); recado("Assinatura guardada apagada.") }, "mal")] : []), botao("Cancelar", () => f(null)),
			el("p", { textContent: "É uma imagem da sua assinatura. Para assinar com certificado digital ICP-Brasil, use o Evolt PDF do computador." })]
	})
	if (!r) return
	comEspera(async () => { let c = r; if (typeof r === "string") { const i = new Image(); i.src = r; await i.decode(); c = await telaDaImagem(i, 2000) } await porImagem(c, 0.35) })
}

// ---------- organizar páginas ----------
async function telaPaginas() {
	const marcadas = new Set(); let grade, titulo, barra, obsMini
	const lista = () => [...marcadas].sort((a, b) => a - b)
	const pintar = () => { titulo.textContent = marcadas.size ? `${marcadas.size} de ${doc.paginas.length} selecionada${marcadas.size > 1 ? "s" : ""}` : `${doc.paginas.length} página${doc.paginas.length > 1 ? "s" : ""}`; [...grade.children].forEach((m, i) => m.setAttribute("aria-pressed", marcadas.has(i))); for (const b of barra.children) b.disabled = b.dataset.sel === "1" && !marcadas.size }
	const encher = () => {
		obsMini?.disconnect()
		obsMini = new IntersectionObserver((es) => es.forEach(async (e) => { if (!e.isIntersecting) return; obsMini.unobserve(e.target); const n = +e.target.dataset.n, [w, h] = doc.paginas[n], v = doc.versao; try { const r = await pedir("desenhar", { n, escala: 240 / Math.max(w, h) }), c = e.target.querySelector("canvas"); if (v === doc.versao) { c.width = r.w; c.height = r.h; c.getContext("2d").putImageData(new ImageData(r.px, r.w, r.h), 0, 0) } } catch { } }), { root: grade, rootMargin: "200px" })
		grade.replaceChildren(...doc.paginas.map((_, n) => { const b = el("button", { className: "mini", onclick: () => { marcadas.has(n) ? marcadas.delete(n) : marcadas.add(n); pintar() } }, el("div", {}, el("canvas", { width: 1, height: 1 })), String(n + 1)); b.dataset.n = n; b.setAttribute("aria-label", `Página ${n + 1}`); obsMini.observe(b); return b })); pintar()
	}
	const ordem = (o, novas) => async () => { const y = grade.scrollTop; if (await mudar("ordenar", { ordem: o() }, { montar: true })) { const s = novas(); marcadas.clear(); s.forEach((x) => marcadas.add(x)); encher(); grade.scrollTop = y } }
	const mover = (d) => {
		const o = doc.paginas.map((_, i) => i), s = lista(), l = d < 0 ? s : [...s].reverse(); let trava = d < 0 ? -1 : o.length
		const novas = l.map((i) => { const j = i + d; if (j === trava) { trava = i; return i } [o[i], o[j]] = [o[j], o[i]]; return j }); return { o, novas }
	}
	// Folhas de pergunta substituem esta; depois de responder, a tela de páginas reabre com a mesma seleção.
	const saida = await folha((f) => {
		grade = el("div", { className: "grade" }); titulo = el("h2"); barra = el("div", { className: "barra" })
		const b = (ic, t, sel, fn) => { const x = el("button", { onclick: fn }, icone(ic), t); x.dataset.sel = sel ? 1 : 0; return x }
		barra.append(
			b("girar", "Girar", 1, async () => { const y = grade.scrollTop; if (await mudar("girar", { paginas: lista(), graus: 90 }, { montar: true })) { encher(); grade.scrollTop = y } }),
			b("antes", "Antes", 1, () => { const m = mover(-1); ordem(() => m.o, () => m.novas)() }), b("depois", "Depois", 1, () => { const m = mover(1); ordem(() => m.o, () => m.novas)() }),
			b("excluir", "Excluir", 1, () => { if (marcadas.size === doc.paginas.length) return recado("O PDF precisa ficar com pelo menos uma página."); ordem(() => doc.paginas.map((_, i) => i).filter((i) => !marcadas.has(i)), () => [])().then(() => recado("Páginas excluídas. Dá para voltar em Desfazer.")) }),
			b("extrair", "Extrair", 1, () => f("extrair")), b("mais", "Adicionar", 0, () => f("adicionar")), b("branca", "Em branco", 0, async () => { const em = marcadas.size ? Math.max(...marcadas) + 1 : doc.paginas.length; if (await mudar("branca", { em }, { montar: true })) { marcadas.clear(); encher() } }), b("dividir", "Dividir", 0, () => f("dividir")))
		queueMicrotask(encher)
		return [el("div", { className: "topo" }, titulo, el("button", { textContent: "Todas", onclick: () => { if (marcadas.size === doc.paginas.length) marcadas.clear(); else doc.paginas.forEach((_, i) => marcadas.add(i)); pintar() } }), el("button", { textContent: "Pronto", onclick: () => f(null) })), grade, barra]
	}, { cheia: true })
	obsMini?.disconnect()
	const nome = doc.nome.replace(/\.pdf$/i, "")
	if (saida === "extrair") { const b = await comEspera(() => pedir("extrair", { paginas: lista() })); if (b) entregar([[`${nome} - páginas.pdf`, b]]) }
	if (saida === "dividir") return telaDividir(marcadas)
	if (saida === "adicionar") {
		const fs = await escolher("application/pdf,.pdf,image/*", true); if (!fs.length) return telaPaginas()
		const em = marcadas.size ? Math.max(...marcadas) + 1 : doc.paginas.length, arquivos = await comEspera(() => ler(fs)); if (!arquivos) return
		try { let feito; await comSenha(async (senha) => { try { feito = await pedir("acrescentar", { arquivos, em, senha }) } catch (e) { throw e } }); await aplicar(feito) } catch (e) { if (e) recado(e.message) }
		telaPaginas()
	}
}

// ---------- dividir ----------
async function telaDividir(marcadas = new Set()) {
	const N = doc.paginas.length, pag = new Set(marcadas), feitas = new Map()
	let modoD = pag.size > 1 ? "paginas" : "faixas", faixas = [[1, N]], cada = 1, unir = false, obsD
	const partes = () => modoD === "faixas" ? faixas : modoD === "fixo" ? (cada >= 1 ? Array.from({ length: Math.ceil(N / cada) }, (_, k) => [k * cada + 1, Math.min(N, (k + 1) * cada)]) : []) : [...pag].sort((a, b) => a - b).map((n) => [n + 1, n + 1])
	const valida = ([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a >= 1 && a <= b && b <= N
	const um = () => { const ps = partes(); return ps.length === 1 || unir && modoD !== "fixo" }
	const ok = await folha((f) => {
		const area = el("div", { className: "previa" }), nota = el("p"), marca = el("input", { type: "checkbox", onchange: () => { unir = marca.checked; resumo() } }), junta = el("label", {}, marca, "Juntar tudo em um PDF só"), sim = botao("Dividir PDF", () => f(true), "sim")
		nota.setAttribute("aria-live", "polite")
		// Só desenha as miniaturas que aparecem na tela, e guarda as últimas para não piscar.
		const miniatura = (n) => { if (!feitas.has(n)) { feitas.set(n, pedir("desenhar", { n, escala: 240 / Math.max(...doc.paginas[n].slice(0, 2)) })); if (feitas.size > 120) feitas.delete(feitas.keys().next().value) } return feitas.get(n) }
		obsD = new IntersectionObserver((es) => es.forEach(async (e) => { if (!e.isIntersecting) return; obsD.unobserve(e.target); try { porNaTela(e.target.querySelector("canvas"), await miniatura(+e.target.dataset.n)) } catch { } }), { root: area, rootMargin: "200px" })
		const cartao = (n, tag = "div") => { const c = el(tag, { className: "mini" }, el("div", {}, el("canvas", { width: 1, height: 1 })), String(n + 1)); c.dataset.n = n; obsD.observe(c); return c }
		const folhasDe = ([a, b]) => (b - a < 3 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a, a + 1, 0, b]).map((n) => n ? cartao(n - 1) : el("b", { textContent: "…", title: `Páginas ${a + 2} a ${b - 1}` }))
		const resumo = () => {
			const ps = partes(), ruim = modoD === "fixo" ? !(Number.isInteger(cada) && cada >= 1 && cada <= N) : !ps.every(valida), demais = !ruim && !um() && ps.length > 50
			sim.disabled = ruim || demais || !ps.length; junta.hidden = modoD === "fixo" || ruim || ps.length < 2; nota.className = ruim || demais ? "ruim" : ""
			nota.textContent = ruim ? `Confira os números: este PDF tem ${plural(N, "página", "páginas")}.` : demais ? "Isso criaria mais de 50 arquivos. Diminua a quantidade de partes." : !ps.length ? "Nenhuma página marcada." : um() ? "Será criado 1 PDF." : `Serão criados ${ps.length} PDFs.`
		}
		const numero = (rotulo, nome, valor, mudou) => { const c = el("input", { type: "number", inputMode: "numeric", min: 1, max: N, value: valor }); c.setAttribute("aria-label", nome); c.oninput = () => { mudou(c.value === "" ? NaN : +c.value); resumo() }; c.onfocus = () => c.select(); return el("label", {}, rotulo, c) }
		const parteDe = (v, k, topo) => { const g = el("div", { className: "parte" }, topo ?? el("h3", { textContent: `Parte ${k + 1}` })), l = el("div", { className: "folhas" }); const encher = () => l.replaceChildren(...(valida(v) ? folhasDe(v) : [])); encher(); g.append(l); return { g, encher } }
		const desenhar = () => {
			for (const b of modos.children) b.setAttribute("aria-pressed", b.dataset.m === modoD)
			if (modoD === "faixas") {
				area.replaceChildren(...faixas.map((v, k) => {
					let p; const tirar = el("button", { className: "tirar", disabled: faixas.length < 2, onclick: () => { faixas.splice(k, 1); desenhar() } }, icone("fechar")); tirar.setAttribute("aria-label", `Tirar a parte ${k + 1}`)
					p = parteDe(v, k, el("div", { className: "faixa" }, el("h3", { textContent: `Parte ${k + 1}` }), numero("da", `Parte ${k + 1}, da página`, v[0], (x) => { v[0] = x; p.encher() }), numero("até", `Parte ${k + 1}, até a página`, v[1], (x) => { v[1] = x; p.encher() }), tirar)); return p.g
				}), botao("+ Adicionar intervalo", () => {
					const u = faixas.at(-1)
					if (faixas.length === 1 && u[0] === 1 && u[1] === N && N > 1) { const m = Math.ceil(N / 2); u[1] = m; faixas.push([m + 1, N]) } else faixas.push([u[1] < N ? u[1] + 1 : N, N])
					desenhar(); area.scrollTop = area.scrollHeight
				}))
			} else if (modoD === "fixo") {
				const lista = el("div", { className: "partes" }), encher = () => { const ps = partes(); lista.replaceChildren(...(cada <= N && ps.length <= 50 ? ps.map((v, k) => parteDe(v, k).g) : [])) }
				area.replaceChildren(el("div", { className: "faixa" }, numero("Páginas em cada PDF", "Páginas em cada PDF", cada, (x) => { cada = Number.isInteger(x) ? x : NaN; encher() })), lista); encher()
			} else {
				const grade = el("div", { className: "grade solta" }, ...doc.paginas.map((_, n) => { const b = cartao(n, "button"); b.setAttribute("aria-label", `Página ${n + 1}`); b.setAttribute("aria-pressed", pag.has(n)); b.onclick = () => { pag.has(n) ? pag.delete(n) : pag.add(n); b.setAttribute("aria-pressed", pag.has(n)); resumo() }; return b }))
				area.replaceChildren(el("div", { className: "topo" }, el("p", { textContent: "Toque nas páginas que quer separar." }), el("button", { textContent: "Todas", onclick: () => { const todas = pag.size === N; pag.clear(); if (!todas) doc.paginas.forEach((_, n) => pag.add(n)); [...grade.children].forEach((b, n) => b.setAttribute("aria-pressed", pag.has(n))); resumo() } })), grade)
			}
			resumo()
		}
		const modos = el("div", { className: "modos" }, ...[["faixas", "Intervalos"], ["fixo", "Quantidade"], ["paginas", "Páginas"]].map(([m, t]) => { const b = el("button", { textContent: t, onclick: () => { modoD = m; area.scrollTop = 0; desenhar() } }); b.dataset.m = m; return b })); modos.setAttribute("role", "group"); modos.setAttribute("aria-label", "Como dividir")
		queueMicrotask(desenhar)
		return [el("div", { className: "topo" }, el("h2", { textContent: "Dividir PDF" }), el("button", { textContent: "Cancelar", onclick: () => f(false) })), modos, area, junta, nota, sim]
	}, { cheia: true, fixa: true })
	obsD?.disconnect()
	if (!ok) return
	const ps = partes(), so = um(), nome = doc.nome.replace(/\.pdf$/i, ""), b = await comEspera(() => pedir("dividir", { partes: ps.map(([a, z]) => Array.from({ length: z - a + 1 }, (_, i) => a - 1 + i)), unir: so }))
	if (b) entregar(so ? [[`${nome} - separado.pdf`, b[0]]] : b.map((x, i) => [`${nome} - parte ${String(i + 1).padStart(2, "0")}, pág ${ps[i][0] === ps[i][1] ? ps[i][0] : ps[i].join("-")}.pdf`, x]))
}

// ---------- metadados ----------
async function telaMetadados() {
	const m = await comEspera(() => pedir("metadados")); if (!m) return
	if (!m.campos.length && !m.outros) return recado("Este PDF não tem metadados.")
	const sim = await folha((f) => [el("h2", { textContent: "Remover metadados" }), el("p", { textContent: "São dados internos do arquivo, que não aparecem nas páginas." }),
		el("dl", { className: "dados" }, ...m.campos.flatMap(([r, v]) => [el("dt", { textContent: r }), el("dd", { textContent: v })]), ...(m.outros ? [el("dt", { textContent: "Outros" }), el("dd", { textContent: "Cópias destes dados ou campos extras dentro do arquivo" })] : [])),
		botao("Remover todos", () => f(true), "sim"), botao("Cancelar", () => f(false))])
	if (sim && await mudar("limparMetadados")) recado("Metadados removidos. Toque em Enviar para salvar o PDF limpo.")
}

// ---------- enviar ----------
const tamanho = (b) => b > 1e6 ? (b / 1e6).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB"
// O iPhone só abre o menu Compartilhar a partir de um toque: primeiro prepara, depois o usuário toca.
function entregar(arqs, aoEnviar) {
	const files = arqs.map(([n, b]) => new File([b], n, { type: "application/pdf" })), total = files.reduce((t, f) => t + f.size, 0), pode = navigator.canShare?.({ files })
	return folha((f) => [el("h2", { textContent: files.length > 1 ? `${files.length} arquivos prontos` : "PDF pronto" }), el("p", { textContent: (files.length > 1 ? "" : files[0].name + " · ") + tamanho(total) }),
		...(pode ? [botao("Compartilhar ou salvar em Arquivos", async () => { try { await navigator.share({ files }); aoEnviar?.(); f(true) } catch (e) { if (e.name !== "AbortError") recado("O iPhone não abriu o menu Compartilhar. Tente de novo.") } }, "sim")]
			: [botao("Baixar", async () => { for (const x of files) { const u = URL.createObjectURL(x), a = el("a", { href: u, download: x.name }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); await esperar(300) } aoEnviar?.(); f(true) }, "sim")]), botao("Fechar", () => f(null))])
}
$("#enviar").onclick = async () => { await encerrarCaixa(true); await terminarTinta(); selecionar(null); modo(null); const v = doc.versao, b = await comEspera(() => pedir("salvar")); if (b) entregar([[doc.nome, b]], () => { enviada = v; guardar(true) }) }

// ---------- tela, teclado e instalação ----------
const vv = visualViewport
function encaixar() { const t = innerHeight - vv.height > 120, s = document.documentElement.style; s.setProperty("--topo", vv.offsetTop + "px"); s.setProperty("--alt", vv.height + "px"); s.setProperty("--tecla", t ? innerHeight - vv.height - vv.offsetTop + "px" : "0px"); document.body.classList.toggle("teclado", t); requestAnimationFrame(mostrarCaixa) }
vv.addEventListener("resize", encaixar); vv.addEventListener("scroll", encaixar); encaixar()
let larguraTela = innerWidth
addEventListener("resize", () => { if (doc && innerWidth !== larguraTela) { larguraTela = innerWidth; redesenhar(); caixa?.ajustar(); if (selecionada) selecionar(selecionada) } })
addEventListener("visibilitychange", () => { if (document.hidden && doc && !$("#editor").hidden) guardar(true) })
const instalado = matchMedia("(display-mode: standalone)").matches || navigator.standalone
$("#instalar").hidden = instalado || !/iPhone|iPad|Macintosh.*Mobile/.test(navigator.userAgent)
navigator.storage?.persist?.()
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch((e) => console.error(e))
pronto.catch((e) => recado(e.message))
mostrarContinuar()
