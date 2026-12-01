#import <Foundation/Foundation.h>
#include "ciclo_do_grafo_falsos.h"

static int falhas = 0;

static void conferir(NSString *nome, BOOL obtido) {
    printf("%s %s\n", obtido ? "ok" : "FALHOU", nome.UTF8String);
    if (!obtido) falhas++;
}

static BOOL paradaOriginal(id grafo, SEL seletor, void *erro) { return NO; }

static void semaforoOriginal(id no, SEL seletor, int32_t capacidade) {}

static BOOL commitQueLanca(id grafo, SEL seletor, long long configuracao, id *erro) {
    @throw [NSException exceptionWithName:@"NomeFalso" reason:@"razao falsa" userInfo:nil];
}

static void zerarRegistro(void) {
    preparar();
    g_quedas = nil;
    [[NSFileManager defaultManager] removeItemAtPath:g_caminhoDoRegistroDeQuedas error:nil];
    [[NSFileManager defaultManager] removeItemAtPath:[g_caminhoDoRegistroDeQuedas stringByAppendingString:@".1"] error:nil];
}

static NSArray<NSDictionary *> *linhasDoRegistro(void) {
    NSString *texto = [NSString stringWithContentsOfFile:g_caminhoDoRegistroDeQuedas encoding:NSUTF8StringEncoding error:nil];
    NSMutableArray *linhas = [NSMutableArray array];
    for (NSString *linha in [texto componentsSeparatedByString:@"\n"]) {
        if (!linha.length) continue;
        id evento = [NSJSONSerialization JSONObjectWithData:[linha dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
        [linhas addObject:evento ?: @{}];
    }
    return linhas;
}

static void eventoTemTodosOsCampos(void) {
    zerarRegistro();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    novoContexto(grafo, novoNo(grafo));
    novoContexto(grafo, novoNo(grafo));
    NSTimeInterval antes = [[NSDate date] timeIntervalSince1970];
    registrarQueda(@"falhou", @"motivo de teste", grafo);
    NSDictionary *noEstado = quedasParaOEstado().firstObject;
    NSDictionary *noArquivo = linhasDoRegistro().firstObject;
    conferir(@"evento: o estado e o arquivo guardam o mesmo evento", [noEstado isEqual:noArquivo] && noEstado != nil);
    conferir(@"evento: tipo e motivo", [noArquivo[@"tipo"] isEqual:@"falhou"] && [noArquivo[@"motivo"] isEqual:@"motivo de teste"]);
    conferir(@"evento: aplicativo que tinha a câmera", [noArquivo[@"aplicativo"] isEqual:@"app.falso"]);
    conferir(@"evento: contextos abertos", [noArquivo[@"contextos"] isEqual:@2]);
    conferir(@"evento: hora e pid", [noArquivo[@"hora"] doubleValue] >= antes && [noArquivo[@"pid"] intValue] == getpid());
    registrarQueda(@"falhou", nil, nil);
    conferir(@"evento: sem grafo e sem motivo guarda texto vazio", [linhasDoRegistro().lastObject[@"aplicativo"] isEqual:@""] && [linhasDoRegistro().lastObject[@"motivo"] isEqual:@""]);
}

static void estadoGuardaSoAsUltimas(void) {
    zerarRegistro();
    for (int i = 0; i < 25; i++) registrarQueda(@"falhou", [NSString stringWithFormat:@"n%d", i], nil);
    NSArray *noEstado = quedasParaOEstado();
    conferir(@"anel: o estado guarda 20", noEstado.count == 20);
    conferir(@"anel: o estado começa na sexta e termina na última", [noEstado.firstObject[@"motivo"] isEqual:@"n5"] && [noEstado.lastObject[@"motivo"] isEqual:@"n24"]);
    conferir(@"anel: o arquivo guarda as 25", linhasDoRegistro().count == 25);
}

static void arquivoGrandeGiraParaOutro(void) {
    zerarRegistro();
    NSData *enchimento = [NSMutableData dataWithLength:600 * 1024];
    [enchimento writeToFile:g_caminhoDoRegistroDeQuedas atomically:YES];
    registrarQueda(@"falhou", @"depois de girar", nil);
    NSString *anterior = [g_caminhoDoRegistroDeQuedas stringByAppendingString:@".1"];
    conferir(@"giro: o arquivo cheio vira .1", [[NSFileManager defaultManager] fileExistsAtPath:anterior]);
    conferir(@"giro: o arquivo novo tem só o evento novo", linhasDoRegistro().count == 1 && [linhasDoRegistro().firstObject[@"motivo"] isEqual:@"depois de girar"]);
}

static void orcamentoDeBuffers(void) {
    zerarRegistro();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    NoFalso *no = novoNo(grafo);
    g_originalInitialSemaphore = semaforoOriginal;
    bridgeInitialSemaphore(no, @selector(graph), 0);
    conferir(@"orçamento: fora do mapa não registra", linhasDoRegistro().count == 0);
    redirecionar(grafo);
    bridgeInitialSemaphore(no, @selector(graph), 4);
    conferir(@"orçamento: mapeado com 4 não registra", linhasDoRegistro().count == 0);
    bridgeInitialSemaphore(no, @selector(graph), 0);
    NSDictionary *evento = linhasDoRegistro().firstObject;
    conferir(@"orçamento: mapeado de 0 para 1 registra uma vez", linhasDoRegistro().count == 1 && [evento[@"tipo"] isEqual:@"orcamento-de-buffers"]);
    conferir(@"orçamento: registra o aplicativo", [evento[@"aplicativo"] isEqual:@"app.falso"]);
}

static void paradaPulada(void) {
    zerarRegistro();
    g_originalGraphStop = paradaOriginal;
    GrafoFalso *camera = novoGrafo(kCameraApp);
    redirecionar(camera);
    bridgeGraphStop(camera, @selector(graph), NULL);
    conferir(@"parada: a da Câmera não registra", linhasDoRegistro().count == 0);
    GrafoFalso *outro = novoGrafo(@"outro.app");
    redirecionar(outro);
    novoContexto(outro, novoNo(outro));
    bridgeGraphStop(outro, @selector(graph), NULL);
    NSDictionary *evento = linhasDoRegistro().firstObject;
    conferir(@"parada: a de outro aplicativo registra uma vez", linhasDoRegistro().count == 1 && [evento[@"tipo"] isEqual:@"parada-pulada"]);
    conferir(@"parada: registra o aplicativo e os contextos que havia", [evento[@"aplicativo"] isEqual:@"outro.app"] && [evento[@"contextos"] isEqual:@1]);
    GrafoFalso *fora = novoGrafo(@"fora.do.mapa");
    bridgeGraphStop(fora, @selector(graph), NULL);
    conferir(@"parada: fora do mapa não registra", linhasDoRegistro().count == 1);
}

static void commitComExcecao(void) {
    zerarRegistro();
    GrafoFalso *grafo = novoGrafo(@"app.falso");
    redirecionar(grafo);
    g_originalGraphCommit = commitQueLanca;
    id erro = nil;
    bridgeGraphCommit(grafo, @selector(graph), 7, &erro);
    NSDictionary *evento = linhasDoRegistro().firstObject;
    conferir(@"commit: a exceção registra uma queda", linhasDoRegistro().count == 1 && [evento[@"tipo"] isEqual:@"falhou"]);
    conferir(@"commit: o motivo traz o nome e a razão", [evento[@"motivo"] isEqual:@"exceção no commit: NomeFalso: razao falsa"]);
    conferir(@"commit: o aplicativo vai junto", [evento[@"aplicativo"] isEqual:@"app.falso"]);
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        eventoTemTodosOsCampos();
        estadoGuardaSoAsUltimas();
        arquivoGrandeGiraParaOutro();
        orcamentoDeBuffers();
        paradaPulada();
        commitComExcecao();
    }
    printf(falhas ? "QUEDAS: %d FALHAS\n" : "QUEDAS: TODOS OS TESTES PASSARAM\n", falhas);
    return falhas ? 1 : 0;
}
