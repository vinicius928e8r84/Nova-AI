#import "config_palco.h"
#import "../ProxyConfig.h"
#include <sys/stat.h>

static NSString *raiz;
static NSString *arquivo_de_config;

static NSString *descrever(ProxyConfig *c) {
    return [NSString stringWithFormat:@"scheme=%@ host=%@ port=%d user=%@ pass=%@ local=%d adivinhado=%d",
            c.scheme, c.host, c.port, c.user, c.pass, c.localPort, c.schemeGuessed];
}

static void mostrar_parse(NSString *bruto) {
    NSString *erro = nil;
    ProxyConfig *c = [ProxyConfig parse:bruto error:&erro];
    NSString *resultado = c ? descrever(c) : [@"erro: " stringByAppendingString:erro ?: @"(sem texto)"];
    printf("parse [%s] => %s\n", bruto.UTF8String, resultado.UTF8String);
}

static void parse_sem_destino_de_erro(void) {
    ProxyConfig *vazio = [ProxyConfig parse:@"" error:NULL];
    ProxyConfig *invalido = [ProxyConfig parse:@"ftp://h.exemplo.com:1002" error:NULL];
    printf("parse sem destino de erro => %s %s\n", vazio ? "objeto" : "nil", invalido ? "objeto" : "nil");
}

static void mostrar_entradas_do_parse(void) {
    NSArray<NSString *> *entradas = @[
        @"", @"   ", @"\"\"", @"''", @"``", @"\"", @"\"h.exemplo.com:1002\"", @"'h.exemplo.com:1002'",
        @"`h.exemplo.com:1002`", @"\"h.exemplo.com:1002'", @"  \" h.exemplo.com:1002 \"  ", @"h.exemplo.com:1002///",
        @"/", @"//", @"h.exemplo.com:1002/\n", @"\tsocks5://h.exemplo.com:1002\n",
        @"://h.exemplo.com:1080", @"http://", @"FTP://h.exemplo.com:1080", @"socks6://h.exemplo.com:1080",
        @"SOCKS4A://h.exemplo.com:1080", @"Https://h.exemplo.com:443", @"socks5h://h.exemplo.com:1080",
        @"socks5://socks5://h.exemplo.com:1080",
        @"h.exemplo.com:1002:usr:senha", @"h.exemplo.com:1002:usr:a:b:c", @"h.exemplo.com:1002:usr:",
        @"h.exemplo.com:1002::senha", @"usr:senha@h.exemplo.com:1002", @"usr:@h.exemplo.com:1002",
        @"usr:se:nha@h.exemplo.com:1002", @"h.exemplo.com:1002@usr:senha", @"h.exemplo.com:1002@usr:",
        @"h.exemplo.com:1002", @"ab:1080", @"abc:1080", @"1.2.3.4:1", @"h_x.com:1080",
        @"h.exemplo.com:0", @"h.exemplo.com:00001", @"h.exemplo.com:65535", @"h.exemplo.com:65536",
        @"h.exemplo.com:99999", @"h.exemplo.com:100000", @"h.exemplo.com:-1", @"h.exemplo.com:12x",
        @"h.exemplo.com:1000", @"h.exemplo.com:3128", @"h.exemplo.com:8080", @"h.exemplo.com:8888",
        @"h.exemplo.com:8000", @"h.exemplo.com:1001", @"h.exemplo.com:8001", @"h.exemplo.com:999",
        @"http://h.exemplo.com:1002", @"https://h.exemplo.com:1000", @"socks4://h.exemplo.com:8080",
        @"h.exemplo.com", @"h.exemplo.com:", @":1002", @"usr@h.exemplo.com:1002", @"h ost.com:1002",
        @"usr:senha@h.exemplo.com", @"a.exemplo.com:1@b.exemplo.com:2", @"h.exemplo.com:1002:usr:senha com espaço",
    ];
    for (NSString *entrada in entradas) mostrar_parse(entrada);
    parse_sem_destino_de_erro();
}

static void escrever_config(NSString *conteudo) {
    NSString *pasta = [arquivo_de_config stringByDeletingLastPathComponent];
    [[NSFileManager defaultManager] createDirectoryAtPath:pasta withIntermediateDirectories:YES attributes:nil error:nil];
    [conteudo writeToFile:arquivo_de_config atomically:NO encoding:NSUTF8StringEncoding error:nil];
}

static void mostrar_load(NSString *nome, NSString *conteudo) {
    if (conteudo) escrever_config(conteudo);
    else [[NSFileManager defaultManager] removeItemAtPath:arquivo_de_config error:nil];
    ProxyConfig *c = [ProxyConfig load];
    printf("load %s => %s\n", nome.UTF8String, c ? descrever(c).UTF8String : "nil");
}

static void mostrar_cenas_do_load(void) {
    mostrar_load(@"arquivo ausente", nil);
    mostrar_load(@"texto que não é json", @"isto não é json");
    mostrar_load(@"json que não é objeto", @"[1,2]");
    mostrar_load(@"objeto vazio", @"{}");
    mostrar_load(@"só host e porta", @"{\"host\":\"h.exemplo.com\",\"port\":1080}");
    mostrar_load(@"tudo preenchido", @"{\"scheme\":\"http\",\"host\":\"h.exemplo.com\",\"port\":8080,\"user\":\"u\",\"pass\":\"p\",\"localPort\":9000}");
    mostrar_load(@"esquema em maiúsculas", @"{\"scheme\":\"HTTP\",\"host\":\"h.exemplo.com\",\"port\":8080}");
    mostrar_load(@"esquema que não existe", @"{\"scheme\":\"ftp\",\"host\":\"h.exemplo.com\",\"port\":8080}");
    mostrar_load(@"esquema vazio", @"{\"scheme\":\"\",\"host\":\"h.exemplo.com\",\"port\":8080}");
    mostrar_load(@"esquema que não é texto", @"{\"scheme\":5,\"host\":\"h.exemplo.com\",\"port\":8080}");
    mostrar_load(@"esquema socks4a", @"{\"scheme\":\"socks4a\",\"host\":\"h.exemplo.com\",\"port\":1080}");
    mostrar_load(@"host vazio", @"{\"host\":\"\",\"port\":1080}");
    mostrar_load(@"porta zero", @"{\"host\":\"h.exemplo.com\",\"port\":0}");
    mostrar_load(@"porta negativa", @"{\"host\":\"h.exemplo.com\",\"port\":-5}");
    mostrar_load(@"porta em texto", @"{\"host\":\"h.exemplo.com\",\"port\":\"1080\"}");
    mostrar_load(@"porta com fração", @"{\"host\":\"h.exemplo.com\",\"port\":1080.9}");
    mostrar_load(@"porta local zero", @"{\"host\":\"h.exemplo.com\",\"port\":1080,\"localPort\":0}");
    mostrar_load(@"porta local em texto", @"{\"host\":\"h.exemplo.com\",\"port\":1080,\"localPort\":\"x\"}");
}

static unsigned modo_do_arquivo(void) {
    struct stat info;
    return stat(arquivo_de_config.fileSystemRepresentation, &info) == 0 ? (unsigned)(info.st_mode & 07777) : 0;
}

static NSString *conteudo_ordenado(void) {
    NSData *dados = [NSData dataWithContentsOfFile:arquivo_de_config];
    id json = dados ? [NSJSONSerialization JSONObjectWithData:dados options:0 error:nil] : nil;
    if (!json) return @"(sem json)";
    NSData *texto = [NSJSONSerialization dataWithJSONObject:json options:NSJSONWritingSortedKeys error:nil];
    return [[NSString alloc] initWithData:texto encoding:NSUTF8StringEncoding];
}

static void mostrar_save(NSString *nome, ProxyConfig *c) {
    NSString *erro = nil;
    [caminhos_pedidos removeAllObjects];
    BOOL ok = [c save:&erro];
    printf("save %s => ok=%d erro=%s modo=%o json=%s\n", nome.UTF8String, ok, (erro ?: @"-").UTF8String,
           modo_do_arquivo(), conteudo_ordenado().UTF8String);
    printf("save %s => caminhos %s\n", nome.UTF8String, [caminhos_pedidos componentsJoinedByString:@" | "].UTF8String);
}

static ProxyConfig *config_completa(void) {
    ProxyConfig *c = [ProxyConfig new];
    c.scheme = @"http";
    c.host = @"h.exemplo.com";
    c.port = 8080;
    c.user = @"usr";
    c.pass = @"senha";
    c.localPort = 9000;
    return c;
}

static void mostrar_cenas_do_save(void) {
    [[NSFileManager defaultManager] removeItemAtPath:[raiz stringByAppendingPathComponent:@"var"] error:nil];
    mostrar_save(@"completo, pasta ausente", config_completa());
    mostrar_save(@"sem nenhum campo", [ProxyConfig new]);
    [[NSFileManager defaultManager] setAttributes:@{NSFilePosixPermissions: @0644} ofItemAtPath:arquivo_de_config error:nil];
    mostrar_save(@"sobre arquivo aberto a todos", config_completa());
    ProxyConfig *relido = [ProxyConfig load];
    printf("save relido => %s\n", relido ? descrever(relido).UTF8String : "nil");
}

static void mostrar_save_sem_pasta_gravavel(void) {
    NSString *arquivo_no_lugar_da_raiz = [raiz stringByAppendingPathComponent:@"arquivo"];
    [@"x" writeToFile:arquivo_no_lugar_da_raiz atomically:NO encoding:NSUTF8StringEncoding error:nil];
    setenv("NOVA_RAIZ", arquivo_no_lugar_da_raiz.fileSystemRepresentation, 1);
    NSString *erro = nil;
    BOOL ok = [config_completa() save:&erro];
    printf("save sem pasta gravável => ok=%d erro=%s\n", ok, (erro ?: @"-").UTF8String);
    setenv("NOVA_RAIZ", raiz.fileSystemRepresentation, 1);
}

int main(void) { @autoreleasepool {
    raiz = [NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"novaproxy-config-%d", getpid()]];
    [[NSFileManager defaultManager] createDirectoryAtPath:raiz withIntermediateDirectories:YES attributes:nil error:nil];
    setenv("NOVA_RAIZ", raiz.fileSystemRepresentation, 1);
    arquivo_de_config = [raiz stringByAppendingString:[ProxyConfig configPath]];
    printf("configPath => %s\n", [ProxyConfig configPath].UTF8String);
    mostrar_entradas_do_parse();
    mostrar_cenas_do_load();
    mostrar_cenas_do_save();
    mostrar_save_sem_pasta_gravavel();
    [[NSFileManager defaultManager] removeItemAtPath:raiz error:nil];
    return 0;
} }
