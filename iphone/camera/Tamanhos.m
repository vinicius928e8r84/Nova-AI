#import "Ponte.h"

static NSString *const kPortaFrontal = @"PortTypeFront";
static NSString *const kPortaTraseira = @"PortTypeBack";

BOOL portaEhFrontal(NSString *porta) {
    return [porta isEqualToString:kPortaFrontal];
}

NSString *portaDaCameraOuTraseira(NSString *porta) {
    return portaEhFrontal(porta) ? kPortaFrontal : kPortaTraseira;
}

static const TamanhoDeSaida kMenorPreviaPlausivel = {320, 240};
static const TamanhoDeSaida kMaiorPreviaPlausivel = {4096, 4096};
static const TamanhoDeSaida kPreviaFrontal = {1440, 1080};
static const TamanhoDeSaida kPreviaTraseira = {1584, 1188};
static const TamanhoDeSaida kFotoFrontal = {3088, 2320};
static const TamanhoDeSaida kFotoTraseira = {4032, 3024};
static const TamanhoDeSaida kFotoFrontalEmVideo = {3840, 2160};
static const TamanhoDeSaida kFotoTraseiraEmVideo = {3520, 1980};
static const TamanhoDeSaida kGravacao = {1920, 1080};

static BOOL saidaPlausivel(TamanhoDeSaida tamanho) {
    return tamanho.largura >= kMenorPreviaPlausivel.largura && tamanho.largura <= kMaiorPreviaPlausivel.largura &&
           tamanho.altura >= kMenorPreviaPlausivel.altura && tamanho.altura <= kMaiorPreviaPlausivel.altura;
}

static TamanhoDeSaida tamanhoPar(TamanhoDeSaida tamanho) {
    return (TamanhoDeSaida){tamanho.largura & ~(size_t)1, tamanho.altura & ~(size_t)1};
}

TamanhoDeSaida tamanhoDaPrevia(NSString *porta, TamanhoDeSaida pedido) {
    if (saidaPlausivel(pedido)) return tamanhoPar(pedido);
    return portaEhFrontal(porta) ? kPreviaFrontal : kPreviaTraseira;
}

BOOL formatoEhDeVideo(TamanhoDeSaida formato) {
    size_t maior = MAX(formato.largura, formato.altura), menor = MIN(formato.largura, formato.altura);
    return menor > 0 && maior * 10 >= menor * 15;
}

TamanhoDeSaida tamanhoDaFoto(NSString *porta, BOOL modoDeVideo) {
    if (modoDeVideo) return portaEhFrontal(porta) ? kFotoFrontalEmVideo : kFotoTraseiraEmVideo;
    return portaEhFrontal(porta) ? kFotoFrontal : kFotoTraseira;
}

int rotacaoDaSaida(TamanhoDeSaida formato) {
    return formato.altura > formato.largura ? 0 : 270;
}

TamanhoDeSaida proporcaoDoQuadroPedido(TamanhoDeSaida formato) {
    return formato.largura > formato.altura ? (TamanhoDeSaida){formato.altura, formato.largura} : formato;
}

NSString *consultaDaProporcao(TamanhoDeSaida proporcao) {
    return [NSString stringWithFormat:@"proporcao=%zux%zu", proporcao.largura, proporcao.altura];
}

NSString *consultaDaCamera(NSString *porta) {
    return portaEhFrontal(porta) ? @"camera=frontal" : @"camera=traseira";
}

TamanhoDeSaida tamanhoDaGravacao(NSString *porta) {
    return kGravacao;
}
