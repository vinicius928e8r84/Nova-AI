#import "Ponte.h"

static NSString *const kPortaFrontal = @"PortTypeFront";
static NSString *const kPortaTraseira = @"PortTypeBack";

BOOL portaEhFrontal(NSString *porta) {
    return [porta isEqualToString:kPortaFrontal];
}

NSString *portaDaCameraOuTraseira(NSString *porta) {
    return portaEhFrontal(porta) ? kPortaFrontal : kPortaTraseira;
}

static BOOL medidaDaSaidaPlausivel(NSUInteger medida, NSUInteger menor, NSUInteger maior) {
    return medida >= menor && medida <= maior;
}

static BOOL saidaPlausivel(NSUInteger largura, NSUInteger altura) {
    return medidaDaSaidaPlausivel(largura, 320, 4096) && medidaDaSaidaPlausivel(altura, 240, 4096);
}

static TamanhoDeSaida tamanhoPar(NSUInteger largura, NSUInteger altura) {
    return (TamanhoDeSaida){largura & ~(NSUInteger)1, altura & ~(NSUInteger)1};
}

TamanhoDeSaida tamanhoDaPrevia(NSString *porta, NSUInteger largura, NSUInteger altura) {
    if (saidaPlausivel(largura, altura)) return tamanhoPar(largura, altura);
    return portaEhFrontal(porta) ? tamanhoPar(1440, 1080) : tamanhoPar(1584, 1188);
}

BOOL formatoEhDeVideo(NSUInteger largura, NSUInteger altura) {
    NSUInteger maior = MAX(largura, altura), menor = MIN(largura, altura);
    return menor > 0 && maior * 10 >= menor * 15;
}

TamanhoDeSaida tamanhoDaFoto(NSString *porta, BOOL modoDeVideo) {
    if (modoDeVideo) return portaEhFrontal(porta) ? tamanhoPar(3840, 2160) : tamanhoPar(3520, 1980);
    return portaEhFrontal(porta) ? tamanhoPar(3088, 2320) : tamanhoPar(4032, 3024);
}

int rotacaoDaSaida(NSUInteger largura, NSUInteger altura) {
    return altura > largura ? 0 : 270;
}

TamanhoDeSaida proporcaoDoQuadroPedido(NSUInteger largura, NSUInteger altura) {
    return largura > altura ? (TamanhoDeSaida){altura, largura} : (TamanhoDeSaida){largura, altura};
}

NSString *consultaDaProporcao(TamanhoDeSaida proporcao) {
    return [NSString stringWithFormat:@"proporcao=%zux%zu", proporcao.largura, proporcao.altura];
}

TamanhoDeSaida tamanhoDaGravacao(NSString *porta) {
    return tamanhoPar(1920, 1080);
}
