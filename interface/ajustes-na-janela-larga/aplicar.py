import pathlib
import sys

BOTAO_DA_JANELA_ESTREITA = 'b.jsx("button",{onClick:()=>{oG(),vl(!0)},className:"p-2 rounded-xl '
FIM_DO_BOTAO_DA_JANELA_ESTREITA = 'title:"Ajustes",children:b.jsx(ea,{size:15})'
FIM_DA_COLUNA_DE_STATUS = ']})]}),b.jsxs("div",{className:`${j==="tools"?"flex":"hidden"} md:flex md:col-span-7'
BOTAO_DA_JANELA_LARGA = (
    ',b.jsxs("button",{onClick:()=>{oG(),vl(!0)},'
    'className:"hidden md:flex py-3 px-4 items-center justify-center gap-2.5 rounded-xl border border-white/10 '
    'bg-[#0A1118] text-white/60 hover:text-white hover:bg-[#0c1a25] hover:border-j-cyan/40 transition-all '
    'tracking-widest uppercase text-[12.5px] shadow-md active:scale-95",'
    'style:{fontFamily:"\'Righteous\', cursive"},'
    'children:[b.jsx(ea,{size:15}),"Ajustes"]})'
)


class Falha(ValueError):
    pass


def exigir_um(texto, trecho, nome):
    achados = texto.count(trecho)
    if achados != 1:
        raise Falha(f'esperava 1 {nome} e achei {achados}: {trecho}')


def por_o_botao(texto):
    exigir_um(texto, BOTAO_DA_JANELA_ESTREITA, 'botão de Ajustes da janela estreita')
    exigir_um(texto, FIM_DO_BOTAO_DA_JANELA_ESTREITA, 'fim do botão de Ajustes da janela estreita')
    exigir_um(texto, FIM_DA_COLUNA_DE_STATUS, 'fim da coluna de status')
    posicao = texto.index(FIM_DA_COLUNA_DE_STATUS)
    return texto[:posicao] + BOTAO_DA_JANELA_LARGA + texto[posicao:]


def principal(argumentos):
    if len(argumentos) != 1:
        print('uso: aplicar.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    try:
        texto = por_o_botao(bundle.read_bytes().decode('utf-8'))
    except Falha as erro:
        print(erro, file=sys.stderr)
        return 1
    bundle.write_bytes(texto.encode('utf-8'))
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
