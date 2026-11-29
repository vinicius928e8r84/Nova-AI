#import "ambiente_palco.h"
#import "../Conexao.h"
#include <spawn.h>
#include <dlfcn.h>
#include <netinet/in.h>
#include <sys/wait.h>
#include <unistd.h>

typedef const char *NomeDeSimbolo;
typedef const char *Caminho;
typedef int ModoDeCarga;
typedef int OpcoesDeEspera;
typedef unsigned int Segundos;
typedef void *Biblioteca;
typedef void *ClienteDeWifi;
typedef char *const *LinhaDoProcesso;
typedef int *CodigoDeSaida;
typedef Boolean *EnergiaDoWifi;
typedef pid_t Processo;
typedef useconds_t Microssegundos;
typedef socklen_t TamanhoDeEndereco;

static BOOL daemon_no_ar;
static Segundos sonos;

static NSString *acao_do_launchctl(LinhaDoProcesso argv) {
    return argv[1] ? [NSString stringWithUTF8String:argv[1]] : @"";
}

static void abrir_daemon_se_o_comando_pede(LinhaDoProcesso argv) {
    NSString *acao = acao_do_launchctl(argv);
    NSString *modo = do_ambiente("NOVA_DAEMON");
    if ([acao isEqualToString:@"kickstart"] && [modo isEqualToString:@"sobe"]) daemon_no_ar = YES;
    if ([acao isEqualToString:@"bootstrap"] && [modo isEqualToString:@"sobe-no-bootstrap"]) daemon_no_ar = YES;
}

int posix_spawn(Processo *pid, Caminho path, const posix_spawn_file_actions_t *acoes,
                const posix_spawnattr_t *atributos, LinhaDoProcesso argv, LinhaDoProcesso envp) {
    printf("[palco] spawn %s %s %s %s\n", path, argv[1] ?: "-", argv[2] ?: "-", argv[3] ?: "-");
    abrir_daemon_se_o_comando_pede(argv);
    *pid = 4242;
    return 0;
}

Processo waitpid(Processo pid, CodigoDeSaida status, OpcoesDeEspera opcoes) {
    *status = ambiente_e("NOVA_LAUNCHCTL", @"falha") ? (3 << 8) : 0;
    return pid;
}

int usleep(Microssegundos microssegundos) {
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

int connect(Soquete fd, const struct sockaddr *endereco, TamanhoDeEndereco tamanho) {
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
