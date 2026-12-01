#import "Ponte.h"
#import <fcntl.h>
#import <unistd.h>
#import <sys/stat.h>

static const NSUInteger kQuedasNoEstado = 20;
static const off_t kTamanhoMaximoDoRegistro = 512 * 1024;

NSMutableArray<NSDictionary *> *g_quedas;
#ifndef CAMINHO_DO_REGISTRO_DE_QUEDAS
#define CAMINHO_DO_REGISTRO_DE_QUEDAS "/var/tmp/obs-graph-bridge-quedas.jsonl"
#endif
NSString *g_caminhoDoRegistroDeQuedas = @CAMINHO_DO_REGISTRO_DE_QUEDAS;

static NSString *aplicativoDoGrafo(id graph) {
    id appID = getObject(graph, "applicationID");
    return [appID isKindOfClass:[NSString class]] ? appID : @"";
}

static NSDictionary *eventoDeQueda(NSString *tipo, NSString *motivo, id graph) {
    [g_lock lock];
    NSUInteger contextos = g_contexts.count;
    [g_lock unlock];
    return @{
        @"tipo":tipo, @"motivo":motivo ?: @"", @"hora":@([[NSDate date] timeIntervalSince1970]),
        @"aplicativo":aplicativoDoGrafo(graph), @"contextos":@(contextos),
        @"pid":@([NSProcessInfo processInfo].processIdentifier)
    };
}

static void guardarNoEstado(NSDictionary *evento) {
    [g_lock lock];
    if (!g_quedas) g_quedas = [NSMutableArray array];
    [g_quedas addObject:evento];
    while (g_quedas.count > kQuedasNoEstado) [g_quedas removeObjectAtIndex:0];
    [g_lock unlock];
}

static void girarRegistroSeGrande(const char *caminho) {
    struct stat info;
    if (stat(caminho, &info) != 0 || info.st_size < kTamanhoMaximoDoRegistro) return;
    NSString *anterior = [NSString stringWithFormat:@"%s.1", caminho];
    rename(caminho, anterior.fileSystemRepresentation);
}

static void anexarAoRegistro(NSDictionary *evento) {
    NSData *json = [NSJSONSerialization dataWithJSONObject:evento options:0 error:nil];
    if (!json) return;
    NSMutableData *linha = [json mutableCopy];
    [linha appendBytes:"\n" length:1];
    const char *caminho = g_caminhoDoRegistroDeQuedas.fileSystemRepresentation;
    girarRegistroSeGrande(caminho);
    int arquivo = open(caminho, O_WRONLY | O_APPEND | O_CREAT, 0644);
    if (arquivo < 0) return;
    write(arquivo, linha.bytes, linha.length);
    close(arquivo);
}

void registrarQueda(NSString *tipo, NSString *motivo, id graph) {
    NSDictionary *evento = eventoDeQueda(tipo, motivo, graph);
    guardarNoEstado(evento);
    anexarAoRegistro(evento);
}

NSArray<NSDictionary *> *quedasParaOEstado(void) {
    [g_lock lock];
    NSArray *copia = [g_quedas copy] ?: @[];
    [g_lock unlock];
    return copia;
}
