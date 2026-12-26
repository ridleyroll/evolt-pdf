// Operações no PDF, sem interface. Roda em um worker, para a tela não travar.
// Coordenadas são sempre as da página como aparece na tela (já girada), em pontos.
import * as mupdf from "./mupdf/mupdf.js"

export class Erro extends Error { }

const A4 = [595.28, 841.89]
let doc = null, nome = "", senha = "", versao = 0
// Histórico: o arquivo inteiro depois de cada mudança. O desfazer do MuPDF se perde ao salvar.
let passos = [], posicao = 0
const LIMITE = 200e6

const { Matrix, ColorSpace, PDFDocument, PDFPage } = mupdf
const texto = (e) => String(e?.message ?? e)

function carregar(bytes, chave) {
	let d
	try { d = new PDFDocument(bytes) } catch { throw new Erro("Este arquivo não é um PDF válido ou está danificado.") }
	if (d.needsPassword() && !d.authenticatePassword(chave || "")) { d.destroy(); throw new Erro(chave ? "SENHA_ERRADA" : "PEDE_SENHA") }
	if (!d.countPages()) { d.destroy(); throw new Erro("Este PDF não tem páginas.") }
	return d
}

const bruto = (d) => { const b = d.saveToBuffer(""); const r = b.asUint8Array().slice(); b.destroy(); return r }
const copia = () => carregar(passos[posicao], senha)
function irPara(k) { const d = carregar(passos[k], senha); doc.destroy(); doc = d; posicao = k }
function registrar() {
	passos.length = posicao + 1
	passos.push(bruto(doc))
	while (passos.length > 2 && (passos.length > 40 || passos.reduce((t, b) => t + b.length, 0) > LIMITE)) passos.shift()
	posicao = passos.length - 1
}
const enxuto = (d) => { const b = d.saveToBuffer("garbage=3,compress"); const r = b.asUint8Array().slice(); b.destroy(); d.destroy(); return r }

function pagina(n, f) {
	const p = doc.loadPage(n)
	try { return f(p) } finally { p.destroy() }
}

// Tudo que altera passa por aqui, para poder desfazer.
function mudar(f) {
	if (!doc.hasPermission("edit")) throw new Erro("Quem criou este PDF bloqueou alterações.")
	try { f(); registrar(); versao++ } catch (e) { irPara(posicao); throw e } // volta ao que era antes da falha
}

function assinado() {
	try { return (doc.getTrailer().get("Root", "AcroForm", "SigFlags").asNumber() & 1) === 1 } catch { return false }
}

function estado() {
	const paginas = []
	for (let i = 0; i < doc.countPages(); i++) paginas.push(pagina(i, (p) => { const b = p.getBounds(); const g = p.getObject().getInheritable("Rotate"); return [b[2] - b[0], b[3] - b[1], (((g.isNumber() ? g.asNumber() : 0) % 360) + 360) % 360] }))
	return { nome, versao, paginas, desfazer: posicao > 0, refazer: posicao < passos.length - 1, assinado: assinado(), travado: !doc.hasPermission("edit") }
}

function paginaDeFoto(d, jpeg) {
	const img = new mupdf.Image(jpeg), w = img.getWidth(), h = img.getHeight()
	const [pw, ph] = w > h ? [A4[1], A4[0]] : A4, k = Math.min((pw - 36) / w, (ph - 36) / h), iw = w * k, ih = h * k
	const res = d.addObject({ XObject: { F: d.addImage(img) } })
	d.insertPage(-1, d.addPage([0, 0, pw, ph], 0, res, `q ${iw} 0 0 ${ih} ${(pw - iw) / 2} ${(ph - ih) / 2} cm /F Do Q`))
	img.destroy()
}

// arquivos: [{tipo: "pdf"|"foto", bytes, senha?}]. Acrescenta em d, na posição "em".
function acrescentar(d, arquivos, em, chave) {
	let k = em
	for (const a of arquivos) {
		let s
		if (a.tipo === "foto") { s = new PDFDocument(); paginaDeFoto(s, a.bytes) } else { s = carregar(a.bytes, a.senha || chave); s.bake(true, true) }
		for (let i = 0; i < s.countPages(); i++) d.graftPage(k++, s, i)
		s.destroy()
	}
}

function linhas(p) {
	const st = p.toStructuredText("preserve-whitespace"), todas = []
	let l
	const fecha = () => { if (l && l.texto.trim()) { l.texto = l.texto.replace(/\s+$/, ""); todas.push(l) } l = null }
	st.walk({
		beginLine(bbox, wmode, dir) { l = { r: [...bbox], reta: !wmode && dir[0] > 0.99, texto: "", fim: 0 } },
		onChar(c, origem, fonte, tamanho, quad, cor) {
			if (!l) return
			// Colunas distantes vêm na mesma linha: separa, para não juntar células de tabela ao editar.
			if (l.texto.trim() && origem[0] - l.fim > tamanho * 1.5) { const n = { r: [quad[0], l.r[1], l.r[2], l.r[3]], reta: l.reta, texto: "", fim: 0 }; l.r[2] = l.fim; fecha(); l = n }
			if (c.trim() && !l.fonte) Object.assign(l, { fonte: fonte.getName(), negrito: fonte.isBold(), italico: fonte.isItalic(), serifa: fonte.isSerif(), mono: fonte.isMono(), tamanho, cor: cor ?? [0], x: origem[0], y: origem[1] })
			if (c.trim() || l.texto) l.texto += c
			if (c.trim()) l.fim = Math.max(quad[2], quad[6])
		},
		endLine: fecha,
	})
	st.destroy()
	for (const t of todas) t.r[2] = Math.max(t.fim, t.r[0] + 1)
	return todas
}

const rgb = (c) => c.length === 1 ? [c[0], c[0], c[0]] : c.length === 4 ? [0, 1, 2].map((i) => (1 - c[i]) * (1 - c[3])) : c.slice(0, 3)

const CP1252 = new Map([..."€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ"].map((c, i) => [c, 128 + i]).filter(([c]) => c !== "\0"))
function codificar(t) {
	return [...t.normalize("NFC")].map((c) => {
		const u = c.codePointAt(0), b = u === 9 ? 32 : u < 128 || (u > 159 && u < 256) ? u : CP1252.get(c)
		if (b === undefined) throw new Erro(`O caractere “${c}” não pode ser usado aqui.`)
		return b
	})
}

const FONTES = { sans: ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique"], serif: ["Times-Roman", "Times-Bold", "Times-Italic", "Times-BoldItalic"], mono: ["Courier", "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique"] }
const largura = (f, t) => [...t].reduce((s, c) => s + f.advanceGlyph(f.encodeCharacter(c.codePointAt(0))), 0)

function escrever(p, { x, y, t, tamanho, cor, familia, negrito, italico, esticar }) {
	const bytes = codificar(t), f = new mupdf.Font(FONTES[familia][(negrito ? 1 : 0) + (italico ? 2 : 0)])
	const po = p.getObject(), chave = "Evolt" + doc.countObjects()
	let res = po.getInheritable("Resources")
	if (!res.isDictionary()) { res = doc.addObject({}); po.put("Resources", res) }
	if (!res.get("Font").isDictionary()) res.put("Font", {})
	res.get("Font").put(chave, doc.addSimpleFont(f, "Latin"))
	const m = Matrix.concat([1, 0, 0, -1, x, y], Matrix.invert(p.getTransform())), hex = bytes.map((b) => b.toString(16).padStart(2, "0")).join("")
	const fluxo = `Q q ${rgb(cor).map((v) => v.toFixed(4)).join(" ")} rg BT /${chave} ${tamanho} Tf ${(esticar * 100).toFixed(2)} Tz ${m.map((v) => v.toFixed(5)).join(" ")} Tm <${hex}> Tj ET Q`
	const antes = po.get("Contents"), novo = doc.newArray()
	novo.push(doc.addStream("q\n", {}))
	if (antes.isArray()) antes.forEach((v) => novo.push(v)); else if (!antes.isNull()) novo.push(antes)
	novo.push(doc.addStream("\n" + fluxo, {}))
	po.put("Contents", novo)
	f.destroy()
}

const anots = (p) => p.getAnnotations().filter((a) => !["Popup", "Link", "Widget"].includes(a.getType()))

function ajustarFreeText(a, d) {
	const [x, y] = d.p, ls = d.texto.split("\n"), f = new mupdf.Font("Helvetica")
	ls.forEach(codificar)
	a.setContents(d.texto)
	a.setDefaultAppearance("Helv", d.tamanho, d.cor)
	a.setBorderWidth(0)
	a.setRect([x, y, x + Math.max(...ls.map((l) => largura(f, l))) * d.tamanho + 8, y + ls.length * d.tamanho * 1.25 + 6])
	f.destroy()
}

function pintar(d, n, escala) {
	const p = d.loadPage(n)
	try {
		const m = Matrix.scale(escala, escala), b = p.getBounds(), w = Math.max(1, Math.round((b[2] - b[0]) * escala)), h = Math.max(1, Math.round((b[3] - b[1]) * escala))
		const pix = new mupdf.Pixmap(ColorSpace.DeviceRGB, [0, 0, w, h], true)
		pix.clear(255)
		const dev = new mupdf.DrawDevice(Matrix.concat(Matrix.translate(-b[0], -b[1]), m), pix)
		p.run(dev, Matrix.identity)
		dev.close(); dev.destroy()
		const px = pix.getPixels().slice()
		pix.destroy()
		return { w, h, px }
	} finally { p.destroy() }
}

const INFO = { Title: "Título", Author: "Autor", Subject: "Assunto", Keywords: "Palavras-chave", Creator: "Criado com", Producer: "Gerado por", CreationDate: "Criado em", ModDate: "Modificado em" }
const data = (t) => { const d = /^(?:D:)?(\d{4})(\d\d)?(\d\d)?(\d\d)?(\d\d)?/.exec(t); return d ? `${d[3] || "01"}/${d[2] || "01"}/${d[1]}` + (d[4] ? ` ${d[4]}:${d[5] || "00"}` : "") : t }
// Objetos que guardam uma segunda cópia dos dados (XMP) ou dados próprios do programa que criou o PDF.
function comExtras(f) {
	for (let i = 1; i < doc.countObjects(); i++) {
		let o
		try { o = doc.newIndirect(i).resolve() } catch { continue }
		if (o.isDictionary() || o.isStream()) for (const k of ["Metadata", "PieceInfo"]) if (!o.get(k).isNull()) f(o, k)
	}
}

export const acoes = {
	abrir({ arquivos, nome: n, senha: s }) {
		let d
		if (arquivos.length === 1 && arquivos[0].tipo === "pdf") d = carregar(arquivos[0].bytes, s)
		else { d = new PDFDocument(); acrescentar(d, arquivos, 0, s); s = "" }
		doc?.destroy()
		doc = d; nome = n; senha = s || ""; versao = 0
		passos = [bruto(doc)]; posicao = 0
		return estado()
	},
	estado,
	renomear({ nome: n }) { nome = n; return estado() },
	desenhar({ n, escala }) {
		return pintar(doc, n, escala)
	},
	// Primeira página e total de páginas de um arquivo que ainda não foi aberto.
	miniatura({ arquivo: a, lado, senha: s }) {
		let d
		if (a.tipo === "foto") { d = new PDFDocument(); paginaDeFoto(d, a.bytes) } else d = carregar(a.bytes, s)
		try { const p = d.loadPage(0), b = p.getBounds(); p.destroy(); return { ...pintar(d, 0, lado / Math.max(b[2] - b[0], b[3] - b[1])), total: d.countPages() } } finally { d.destroy() }
	},
	desfazer() { if (posicao > 0) { irPara(posicao - 1); versao++ } return estado() },
	refazer() { if (posicao < passos.length - 1) { irPara(posicao + 1); versao++ } return estado() },

	girar({ paginas, graus }) {
		mudar(() => { for (const n of paginas) { const o = doc.findPage(n), r = o.getInheritable("Rotate"); o.put("Rotate", (((r.isNumber() ? r.asNumber() : 0) + graus) % 360 + 360) % 360) } })
		return estado()
	},
	ordenar({ ordem }) {
		if (!ordem.length) throw new Erro("O PDF precisa ficar com pelo menos uma página.")
		mudar(() => doc.rearrangePages(ordem))
		return estado()
	},
	acrescentar({ arquivos, em, senha: s }) { mudar(() => acrescentar(doc, arquivos, em, s)); return estado() },
	branca({ em }) {
		const [w, h] = pagina(Math.max(0, em - 1), (p) => { const b = p.getBounds(); return [b[2] - b[0], b[3] - b[1]] })
		mudar(() => doc.insertPage(em, doc.addPage([0, 0, w, h], 0, doc.addObject({}), "")))
		return estado()
	},
	extrair({ paginas }) { const d = copia(); d.rearrangePages(paginas); return enxuto(d) },
	// partes: [[0, 1, 2], [4]], uma lista de páginas por arquivo. Com unir, sai um arquivo só, na ordem pedida.
	dividir({ partes, unir }) {
		const total = doc.countPages()
		if (!partes.length || partes.some((p) => !p.length || p.some((n) => !Number.isInteger(n) || n < 0 || n >= total))) throw new Erro(`Confira os números: este PDF tem ${total} página${total > 1 ? "s" : ""}.`)
		if (unir) return [acoes.extrair({ paginas: partes.flat() })]
		if (partes.length > 50) throw new Erro("Isso criaria mais de 50 arquivos. Aumente o número de páginas por arquivo.")
		return partes.map((paginas) => acoes.extrair({ paginas }))
	},
	metadados() {
		const info = doc.getTrailer().get("Info"), campos = []; let outros = false
		if (info.isDictionary()) info.forEach((v, k) => {
			const t = v.isString() ? v.asString().trim() : v.isName() ? v.asName() : ""
			if (!INFO[k]) outros = true; else if (t) campos.push([INFO[k], k.endsWith("Date") ? data(t) : t])
		})
		comExtras(() => { outros = true })
		return { campos, outros }
	},
	limparMetadados() {
		mudar(() => {
			const info = doc.getTrailer().get("Info"), chaves = []
			if (info.isDictionary()) { info.forEach((_, k) => chaves.push(k)); for (const k of chaves) info.delete(k) }
			doc.getTrailer().delete("Info") // pega o trailer de novo: a primeira mudança no arquivo cria outro
			comExtras((o, k) => { const x = o.get(k); if (x.isStream()) x.writeStream(""); o.delete(k) })
		})
		return estado()
	},
	salvar() { return enxuto(copia()) },
	bruto() { return passos[posicao].slice() },

	linhas({ n }) { return pagina(n, linhas) },
	trocar({ n, i, texto: novo, tamanho, cor, negrito, italico }) {
		mudar(() => pagina(n, (p) => {
			const l = linhas(p)[i]
			if (!l?.reta) throw new Erro("Este texto está inclinado e não pode ser editado aqui.")
			if (novo.trim()) codificar(novo)
			const h = l.r[3] - l.r[1], a = p.createAnnotation("Redact")
			a.setRect([l.r[0] + 0.2, l.r[1] + h * 0.4, l.r[2] - 0.2, l.r[1] + h * 0.65]) // faixa do meio, para não apagar as linhas vizinhas
			a.update()
			a.applyRedaction(0, PDFPage.REDACT_IMAGE_NONE, PDFPage.REDACT_LINE_ART_NONE, PDFPage.REDACT_TEXT_REMOVE)
			if (!novo.trim()) return
			const familia = l.mono ? "mono" : l.serifa ? "serif" : "sans", f = new mupdf.Font(FONTES[familia][(l.negrito ? 1 : 0) + (l.italico ? 2 : 0)])
			const natural = largura(f, l.texto) * l.tamanho
			f.destroy()
			// Mantém o texto tão largo quanto era na fonte original.
			const esticar = natural > 0 ? Math.min(1.25, Math.max(0.75, (l.r[2] - l.x) / natural)) : 1
			escrever(p, { x: l.x, y: l.y, t: novo.replace(/\s+$/, ""), tamanho: tamanho || l.tamanho, cor: cor || l.cor, familia, negrito, italico, esticar })
		}))
		return estado()
	},

	selecao({ n, p, q }) { return pagina(n, (pg) => { const st = pg.toStructuredText(""), r = st.highlight(p, q, 200); st.destroy(); return r }) },
	marcar({ n, tipo, quads, cor }) {
		if (!quads.length) return estado()
		mudar(() => pagina(n, (p) => { const a = p.createAnnotation(tipo); a.setColor(cor); a.setQuadPoints(quads); a.update() }))
		return estado()
	},
	riscar({ n, tracos, cor, largura: w }) {
		mudar(() => pagina(n, (p) => { const a = p.createAnnotation("Ink"); a.setColor(cor); a.setBorderWidth(w); a.setInkList(tracos); a.update() }))
		return estado()
	},
	texto({ n, i, ...d }) {
		mudar(() => pagina(n, (p) => { const a = i == null ? p.createAnnotation("FreeText") : anots(p)[i]; ajustarFreeText(a, d); a.update() }))
		return estado()
	},
	nota({ n, i, p: pt, texto: t }) {
		mudar(() => pagina(n, (p) => {
			const a = i == null ? p.createAnnotation("Text") : anots(p)[i]
			if (i == null) { a.setRect([pt[0], pt[1], pt[0] + 20, pt[1] + 20]); a.setColor([1, 0.76, 0.05]) }
			a.setContents(t); a.update()
		}))
		return estado()
	},
	// O carimbo gira junto com a página: a tela manda a imagem já virada ao contrário do giro (paginas[n][2]).
	imagem({ n, r, bytes }) {
		mudar(() => pagina(n, (p) => { const img = new mupdf.Image(bytes), a = p.createAnnotation("Stamp"); a.setRect(r); a.setStampImage(img); a.setRect(r); a.update(); img.destroy() }))
		return estado()
	},
	anotacoes({ n }) {
		return pagina(n, (p) => anots(p).map((a, i) => {
			const tipo = a.getType(), v = { i, tipo, r: a.getBounds(), texto: a.getContents() }
			if (tipo === "FreeText") { const d = a.getDefaultAppearance(); v.r = a.getRect(); v.tamanho = d.size; v.cor = d.color }
			return v
		}))
	},
	moverAnotacao({ n, i, r }) {
		mudar(() => pagina(n, (p) => {
			const a = anots(p)[i], b = a.hasRect() ? a.getRect() : a.getBounds()
			if (a.hasRect()) a.setRect(r)
			else if (a.hasInkList()) { const kx = (r[2] - r[0]) / (b[2] - b[0] || 1), ky = (r[3] - r[1]) / (b[3] - b[1] || 1); a.setInkList(a.getInkList().map((t) => t.map(([x, y]) => [r[0] + (x - b[0]) * kx, r[1] + (y - b[1]) * ky]))) }
			else throw new Erro("Esta marcação não pode ser movida.")
			a.update()
		}))
		return estado()
	},
	apagarAnotacao({ n, i }) { mudar(() => pagina(n, (p) => p.deleteAnnotation(anots(p)[i]))); return estado() },

	campos({ n }) {
		return pagina(n, (p) => p.getWidgets().map((w, i) => ({
			i, tipo: w.getFieldType(), r: w.getBounds(), valor: w.getValue(), rotulo: w.getLabel(), fixo: !!(w.getFieldFlags() & 1), linhas: w.isMultiline(), max: w.getMaxLen(),
			opcoes: w.isChoice() ? w.getOptions() : [],
		})))
	},
	preencher({ n, i, valor }) {
		mudar(() => pagina(n, (p) => {
			const w = p.getWidgets()[i]
			if (w.isCheckbox() || w.isRadioButton()) w.toggle(); else if (w.isChoice()) w.setChoiceValue(valor); else w.setTextValue(valor)
			w.update(); p.update()
		}))
		return estado()
	},
}

export function executar(acao, args) {
	try { return { ok: acoes[acao](args || {}) } } catch (e) { return { erro: e instanceof Erro ? e.message : "Não foi possível concluir. " + texto(e), previsto: e instanceof Erro } }
}

if (typeof WorkerGlobalScope !== "undefined") {
	self.onmessage = ({ data: { id, acao, args } }) => {
		const r = executar(acao, args), t = r.ok instanceof Uint8Array ? [r.ok.buffer] : r.ok?.px ? [r.ok.px.buffer] : Array.isArray(r.ok) && r.ok[0] instanceof Uint8Array ? r.ok.map((b) => b.buffer) : []
		self.postMessage({ id, ...r }, t)
	}
	self.postMessage({ pronto: true })
}
