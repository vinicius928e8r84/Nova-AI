#include <CoreFoundation/CoreFoundation.h>
#include <spawn.h>
#include <dlfcn.h>
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <netinet/in.h>

typedef const char *NomeDeVariavel;
typedef const char *NomeDeSimbolo;
typedef const char *Caminho;
typedef int Soquete;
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

static int daemon_no_ar;
static Segundos sonos;

static int ambiente_e(NomeDeVariavel nome, NomeDeVariavel esperado) {
    const char *valor = getenv(nome);
    return valor && strcmp(valor, esperado) == 0;
}

static void abrir_daemon_se_o_comando_pede(LinhaDoProcesso argv) {
    const char *acao = argv[1] ? argv[1] : "";
    if (strcmp(acao, "kickstart") == 0 && ambiente_e("NOVA_DAEMON", "sobe")) daemon_no_ar = 1;
    if (strcmp(acao, "bootstrap") == 0 && ambiente_e("NOVA_DAEMON", "sobe-no-bootstrap")) daemon_no_ar = 1;
}

int posix_spawn(Processo *pid, Caminho path, const posix_spawn_file_actions_t *acoes,
                const posix_spawnattr_t *atributos, LinhaDoProcesso argv, LinhaDoProcesso envp) {
    printf("[palco] spawn %s %s %s %s\n", path, argv[1] ? argv[1] : "-", argv[2] ? argv[2] : "-", argv[3] ? argv[3] : "-");
    abrir_daemon_se_o_comando_pede(argv);
    *pid = 4242;
    return 0;
}

Processo waitpid(Processo pid, CodigoDeSaida status, OpcoesDeEspera opcoes) {
    *status = ambiente_e("NOVA_LAUNCHCTL", "falha") ? (3 << 8) : 0;
    return pid;
}

int usleep(Microssegundos microssegundos) {
    return 0;
}

Segundos sleep(Segundos segundos) {
    const char *limite = getenv("NOVA_SONOS");
    fprintf(stderr, "[palco] sleep %u\n", segundos);
    if (++sonos >= (Segundos)atoi(limite ? limite : "")) {
        fprintf(stderr, "[palco] parou depois de %u sonos\n", sonos);
        exit(9);
    }
    return 0;
}

int connect(Soquete fd, const struct sockaddr *endereco, TamanhoDeEndereco tamanho) {
    const struct sockaddr_in *ip = (const struct sockaddr_in *)endereco;
    int aberta = daemon_no_ar || ambiente_e("NOVA_DAEMON", "no-ar");
    printf("[palco] connect %u %s\n", ntohs(ip->sin_port), aberta ? "aberta" : "fechada");
    errno = aberta ? 0 : ECONNREFUSED;
    return aberta ? 0 : -1;
}

static ClienteDeWifi fabricar_cliente(CFAllocatorRef alocador, ClienteDeWifi molde) {
    return ambiente_e("NOVA_WIFI", "sem-cliente") ? NULL : (ClienteDeWifi)1;
}

static int ler_energia(ClienteDeWifi cliente, EnergiaDoWifi ligado) {
    *ligado = ambiente_e("NOVA_WIFI", "ligado");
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

static int simbolo_ausente(SimboloDoWifi simbolo) {
    return simbolo.ausente_quando && ambiente_e("NOVA_WIFI", simbolo.ausente_quando);
}

Biblioteca dlopen(Caminho caminho, ModoDeCarga modo) {
    printf("[palco] dlopen %s\n", caminho);
    return ambiente_e("NOVA_WIFI", "sem-biblioteca") ? NULL : (Biblioteca)1;
}

void *dlsym(Biblioteca biblioteca, NomeDeSimbolo nome) {
    for (size_t i = 0; i < sizeof(kSimbolosDoWifi) / sizeof(kSimbolosDoWifi[0]); i++) {
        if (strcmp(nome, kSimbolosDoWifi[i].nome) == 0) return simbolo_ausente(kSimbolosDoWifi[i]) ? NULL : kSimbolosDoWifi[i].funcao;
    }
    return NULL;
}
