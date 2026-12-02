#import "Decisao.h"

static const NSInteger kMaiorEstadoTermico = 3;

static BOOL ControleVale(NSDictionary *controle, NSTimeInterval idade) {
    if (![controle[@"enabled"] isEqual:@YES]) return NO;
    NSNumber *validade = controle[@"validForSeconds"];
    if (![validade isKindOfClass:[NSNumber class]]) return NO;
    return idade >= 0 && idade <= validade.doubleValue;
}

static NSDictionary *ControleDoConteudo(NSData *conteudo) {
    if (!conteudo.length) return nil;
    id controle = [NSJSONSerialization JSONObjectWithData:conteudo options:0 error:nil];
    return [controle isKindOfClass:[NSDictionary class]] ? controle : nil;
}

NSInteger EstadoTermicoParaOApp(NSData *conteudoDoControle, NSTimeInterval idadeDoControle, NSInteger estadoReal) {
    NSDictionary *controle = ControleDoConteudo(conteudoDoControle);
    if (!controle || !ControleVale(controle, idadeDoControle)) return estadoReal;
    NSNumber *estado = controle[@"thermalState"];
    if (![estado isKindOfClass:[NSNumber class]]) return estadoReal;
    NSInteger valor = estado.integerValue;
    return valor >= 0 && valor <= kMaiorEstadoTermico ? valor : estadoReal;
}
