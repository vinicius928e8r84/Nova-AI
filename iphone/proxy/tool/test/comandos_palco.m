#import <Foundation/Foundation.h>
#import <objc/runtime.h>
#import "../ProxyConfig.h"
#import "../SysProxy.h"
#import "../Forwarder.h"
#import "../Conexao.h"
#include <spawn.h>
#include <dlfcn.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <sys/wait.h>
#include <unistd.h>

typedef const char *NomeDeVariavel;
typedef const char *NomeDeSimbolo;
typedef const char *Caminho;
typedef int Porta;
typedef int ModoDeCarga;
typedef int OpcoesDeEspera;
typedef unsigned int Segundos;
typedef void *Biblioteca;
typedef void *ClienteDeWifi;
typedef char *const *LinhaDoProcesso;
typedef int *CodigoDeSaida;
typedef Boolean *EnergiaDoWifi;

static BOOL daemon_no_ar;
static Segundos sonos;

static NSString *do_ambiente(NomeDeVariavel nome) {
    const char *valor = getenv(nome);
    return valor ? [NSString stringWithUTF8String:valor] : @"";
}

static BOOL ambiente_e(NomeDeVariavel nome, NSString *esperado) {
    return [do_ambiente(nome) isEqualToString:esperado];
}

int run_forwarder(ProxyConfig *config) {
    printf("[palco] run_forwarder %s://%s:%d local=%d\n", config.scheme.UTF8String, config.host.UTF8String,
           config.port, config.localPort);
    return 7;
}

BOOL SysProxyApply(NSString *host, Porta port, NSString **error) {
    printf("[palco] SysProxyApply %s %d\n", host.UTF8String, port);
    if (!ambiente_e("NOVA_SISTEMA", @"recusa")) return YES;
    if (error) *error = @"o sistema recusou (palco)";
    return NO;
}

BOOL SysProxyClear(NSString **error) {
    printf("[palco] SysProxyClear\n");
    if (!ambiente_e("NOVA_SISTEMA", @"recusa")) return YES;
    if (error) *error = @"o sistema recusou limpar (palco)";
    return NO;
}

NSDictionary *SysProxyCurrent(void) {
    NSString *texto = do_ambiente("NOVA_PROXIES");
    if (!texto.length) return nil;
    return [NSJSONSerialization JSONObjectWithData:[texto dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
}

static NSString *acao_do_launchctl(LinhaDoProcesso argv) {
    return argv[1] ? [NSString stringWithUTF8String:argv[1]] : @"";
}

static void abrir_daemon_se_o_comando_pede(LinhaDoProcesso argv) {
    NSString *acao = acao_do_launchctl(argv);
    NSString *modo = do_ambiente("NOVA_DAEMON");
    if ([acao isEqualToString:@"kickstart"] && [modo isEqualToString:@"sobe"]) daemon_no_ar = YES;
    if ([acao isEqualToString:@"bootstrap"] && [modo isEqualToString:@"sobe-no-bootstrap"]) daemon_no_ar = YES;
}

int posix_spawn(pid_t *pid, Caminho path, const posix_spawn_file_actions_t *acoes,
                const posix_spawnattr_t *atributos, LinhaDoProcesso argv, LinhaDoProcesso envp) {
    printf("[palco] spawn %s %s %s %s\n", path, argv[1] ?: "-", argv[2] ?: "-", argv[3] ?: "-");
    abrir_daemon_se_o_comando_pede(argv);
    *pid = 4242;
    return 0;
}

pid_t waitpid(pid_t pid, CodigoDeSaida status, OpcoesDeEspera opcoes) {
    *status = ambiente_e("NOVA_LAUNCHCTL", @"falha") ? (3 << 8) : 0;
    return pid;
}

int usleep(useconds_t microssegundos) {
    return 0;
}

Segundos sleep(Segundos segundos) {
    fprintf(stderr, "[palco] sleep %u\n", segundos);
    if (++sonos >= (Segundos)atoi(do_ambiente("NOVA_SONOS").UTF8String)) {
        fprintf(stderr, "[palco] parou depois de %u sonos\n", sonos);
        exit(9);
    }
    return 0;
}

int connect(Soquete fd, const struct sockaddr *endereco, socklen_t tamanho) {
    const struct sockaddr_in *ip = (const struct sockaddr_in *)endereco;
    BOOL aberta = daemon_no_ar || ambiente_e("NOVA_DAEMON", @"no-ar");
    printf("[palco] connect %u %s\n", ntohs(ip->sin_port), aberta ? "aberta" : "fechada");
    errno = aberta ? 0 : ECONNREFUSED;
    return aberta ? 0 : -1;
}

static ClienteDeWifi fabricar_cliente(CFAllocatorRef alocador, ClienteDeWifi molde) {
    return ambiente_e("NOVA_WIFI", @"sem-cliente") ? NULL : (ClienteDeWifi)1;
}

static int ler_energia(ClienteDeWifi cliente, EnergiaDoWifi ligado) {
    *ligado = ambiente_e("NOVA_WIFI", @"ligado");
    return 0;
}

static void agendar_cliente(ClienteDeWifi cliente, CFRunLoopRef laco, CFStringRef modo) {
    printf("[palco] agendou o cliente de wifi\n");
}

typedef struct {
    NomeDeSimbolo nome;
    void *funcao;
    NomeDeVariavel ausente_quando;
} SimboloDoWifi;

static const SimboloDoWifi kSimbolosDoWifi[] = {
    { "WiFiManagerClientCreate", fabricar_cliente, "sem-funcoes" },
    { "WiFiManagerClientGetPower", ler_energia, NULL },
    { "WiFiManagerClientScheduleWithRunLoop", agendar_cliente, "sem-agenda" },
};

static BOOL simbolo_ausente(SimboloDoWifi simbolo) {
    return simbolo.ausente_quando && ambiente_e("NOVA_WIFI", [NSString stringWithUTF8String:simbolo.ausente_quando]);
}

Biblioteca dlopen(Caminho caminho, ModoDeCarga modo) {
    printf("[palco] dlopen %s\n", caminho);
    return ambiente_e("NOVA_WIFI", @"sem-biblioteca") ? NULL : (Biblioteca)1;
}

void *dlsym(Biblioteca biblioteca, NomeDeSimbolo nome) {
    for (size_t i = 0; i < sizeof(kSimbolosDoWifi) / sizeof(kSimbolosDoWifi[0]); i++) {
        if (strcmp(nome, kSimbolosDoWifi[i].nome) == 0) return simbolo_ausente(kSimbolosDoWifi[i]) ? NULL : kSimbolosDoWifi[i].funcao;
    }
    return NULL;
}

@interface ProtocoloDoPalco : NSURLProtocol
@end

@implementation ProtocoloDoPalco

+ (BOOL)canInitWithRequest:(NSURLRequest *)request { return YES; }

+ (NSURLRequest *)canonicalRequestForRequest:(NSURLRequest *)request { return request; }

- (void)responderComTexto:(NSString *)texto {
    NSData *dados = [texto dataUsingEncoding:NSUTF8StringEncoding];
    NSHTTPURLResponse *resposta = [[NSHTTPURLResponse alloc] initWithURL:self.request.URL statusCode:200 HTTPVersion:@"HTTP/1.1" headerFields:nil];
    [self.client URLProtocol:self didReceiveResponse:resposta cacheStoragePolicy:NSURLCacheStorageNotAllowed];
    [self.client URLProtocol:self didLoadData:dados];
    [self.client URLProtocolDidFinishLoading:self];
}

- (void)startLoading {
    printf("[palco] GET %s\n", self.request.URL.absoluteString.UTF8String);
    if (ambiente_e("NOVA_IP", @"erro")) {
        NSError *erro = [NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorTimedOut userInfo:@{NSLocalizedDescriptionKey: @"o tempo acabou (palco)"}];
        [self.client URLProtocol:self didFailWithError:erro];
        return;
    }
    [self responderComTexto:do_ambiente("NOVA_IP")];
}

- (void)stopLoading {}

@end

typedef NSURLSession *(*CriarSessao)(id, SEL, NSURLSessionConfiguration *);

static NSString *proxies_da_configuracao(NSURLSessionConfiguration *configuracao) {
    NSDictionary *proxies = configuracao.connectionProxyDictionary;
    if (!proxies) return @"nil";
    return [[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:proxies options:NSJSONWritingSortedKeys error:nil]
                                 encoding:NSUTF8StringEncoding];
}

__attribute__((constructor)) static void instalar_sessao_do_palco(void) {
    SEL seletor = @selector(sessionWithConfiguration:);
    Method metodo = class_getClassMethod([NSURLSession class], seletor);
    CriarSessao original = (CriarSessao)method_getImplementation(metodo);
    method_setImplementation(metodo, imp_implementationWithBlock(^NSURLSession *(id classe, NSURLSessionConfiguration *configuracao) {
        printf("[palco] sessao proxies=%s pedido=%.0f recurso=%.0f\n", proxies_da_configuracao(configuracao).UTF8String,
               configuracao.timeoutIntervalForRequest, configuracao.timeoutIntervalForResource);
        configuracao.protocolClasses = @[[ProtocoloDoPalco class]];
        return original(classe, seletor, configuracao);
    }));
}
