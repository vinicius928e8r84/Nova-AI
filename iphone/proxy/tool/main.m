#import <Foundation/Foundation.h>
#import "ProxyConfig.h"
#import "SysProxy.h"
#import "Forwarder.h"
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <unistd.h>
#include <errno.h>
#include <spawn.h>
#include <sys/wait.h>
#include <dlfcn.h>
#include <CoreFoundation/CoreFoundation.h>

static const char *kLaunchctl = "/var/jb/usr/bin/launchctl";
static const char *kJob = "system/com.aquiles.novaproxy";
static const char *kPlist = "/var/jb/Library/LaunchDaemons/com.aquiles.novaproxy.plist";


typedef int Porta;
typedef int EstadoDoWifi;

typedef struct {
    int argc;
    char **argv;
} LinhaDeComando;

static EstadoDoWifi wifi_power(void) {
    void *h = dlopen("/System/Library/PrivateFrameworks/MobileWiFi.framework/MobileWiFi", RTLD_LAZY);
    if (!h) return -1;
    typedef void *(*CreateFn)(CFAllocatorRef, void *);
    typedef int (*GetFn)(void *, Boolean *);
    typedef void (*SchedFn)(void *, CFRunLoopRef, CFStringRef);
    CreateFn create = (CreateFn)dlsym(h, "WiFiManagerClientCreate");
    GetFn get = (GetFn)dlsym(h, "WiFiManagerClientGetPower");
    SchedFn sched = (SchedFn)dlsym(h, "WiFiManagerClientScheduleWithRunLoop");
    if (!create || !get) return -1;
    void *client = create(kCFAllocatorDefault, NULL);
    if (!client) return -1;
    if (sched) sched(client, CFRunLoopGetCurrent(), kCFRunLoopCommonModes);
    CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.3, false);
    Boolean on = NO;
    get(client, &on);
    return on ? 1 : 0;
}

static const char *rotulo_do_wifi(EstadoDoWifi wifi) {
    if (wifi == 1) return "on";
    return wifi == 0 ? "off" : "unknown";
}

static int port_open(Porta port) {
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) return 0;
    struct timeval tv = { .tv_sec = 1, .tv_usec = 0 };
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
    struct sockaddr_in a = {0};
    a.sin_family = AF_INET;
    a.sin_port = htons((uint16_t)port);
    a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    int ok = connect(fd, (struct sockaddr *)&a, sizeof(a)) == 0;
    close(fd);
    return ok;
}

extern char **environ;

static int run_cmd(const char *path, char *const argv[]) {
    pid_t pid = 0;
    int status = 0;
    if (posix_spawn(&pid, path, NULL, NULL, argv, environ) != 0) return -1;
    waitpid(pid, &status, 0);
    return WIFEXITED(status) ? WEXITSTATUS(status) : -1;
}

static void restart_daemon(Porta port) {
    char *kick[] = { (char *)kLaunchctl, "kickstart", "-k", (char *)kJob, NULL };
    run_cmd(kLaunchctl, kick);
    for (int i = 0; i < 30 && !port_open(port); i++) usleep(100000);
    if (!port_open(port)) {
        char *boot[] = { (char *)kLaunchctl, "bootstrap", "system", (char *)kPlist, NULL };
        run_cmd(kLaunchctl, boot);
        for (int i = 0; i < 30 && !port_open(port); i++) usleep(100000);
    }
}

static NSString *proxyLabel(NSDictionary *p) {
    if (![p isKindOfClass:[NSDictionary class]]) return @"off";
    if ([p[@"HTTPEnable"] intValue] == 0) return @"off";
    NSString *host = p[@"HTTPProxy"];
    if (![host isKindOfClass:[NSString class]] || host.length == 0) return @"off";
    return [NSString stringWithFormat:@"on %@:%@", host, p[@"HTTPPort"] ?: @"?"];
}

static int cmd_status(void) {
    ProxyConfig *cfg = [ProxyConfig load];
    NSDictionary *p = SysProxyCurrent();
    NSString *state = proxyLabel(p);
    int daemon = cfg ? port_open(cfg.localPort) : 0;
    NSString *upstream = cfg ? [NSString stringWithFormat:@"%@://%@:%d", cfg.scheme ?: @"socks5", cfg.host, cfg.port] : @"-";
    int wifi = wifi_power();
    printf("%s local=%d upstream=%s daemon=%s wifi=%s uid=%d\n",
           state.UTF8String,
           cfg ? cfg.localPort : 8899,
           upstream.UTF8String,
           daemon ? "running" : "stopped",
           rotulo_do_wifi(wifi), geteuid());
    return 0;
}

static int ligar_proxy_local(ProxyConfig *cfg) {
    restart_daemon(cfg.localPort);
    if (!port_open(cfg.localPort)) {
        fprintf(stderr, "erro: o proxy local não subiu em 127.0.0.1:%d (veja /var/jb/var/log/novaproxy.log)\n", cfg.localPort);
        return 3;
    }
    NSString *err = nil;
    if (!SysProxyApply(@"127.0.0.1", cfg.localPort, &err)) {
        fprintf(stderr, "erro ao aplicar no Wi-Fi: %s\n", err.UTF8String);
        return 4;
    }
    return 0;
}

static void avisar_esquema_adivinhado(ProxyConfig *cfg) {
    if (!cfg.schemeGuessed) return;
    fprintf(stderr, "aviso: a string não dizia o esquema; usei %s pela porta %d "
                    "(para escolher, use socks5://, socks4://, http:// ou https:// na frente)\n",
            cfg.scheme.UTF8String, cfg.port);
}

static int relatar_proxy_aplicado(ProxyConfig *cfg) {
    int wifi = wifi_power();
    printf("ok %s://%s:%d via 127.0.0.1:%d wifi=%s\n", cfg.scheme.UTF8String, cfg.host.UTF8String, cfg.port,
           cfg.localPort, rotulo_do_wifi(wifi));
    if (wifi == 0) fprintf(stderr, "aviso: Wi-Fi desligado no momento\n");
    return 0;
}

static int cmd_set(NSString *raw) {
    NSString *err = nil;
    ProxyConfig *cfg = [ProxyConfig parse:raw error:&err];
    if (!cfg) {
        fprintf(stderr, "erro: %s\n", err.UTF8String ?: "proxy inválido");
        return 2;
    }
    if (![cfg save:&err]) {
        fprintf(stderr, "erro: %s\n", err.UTF8String);
        return 2;
    }

    int falha = ligar_proxy_local(cfg);
    if (falha) return falha;
    avisar_esquema_adivinhado(cfg);
    return relatar_proxy_aplicado(cfg);
}

static int cmd_reapply(void) {
    ProxyConfig *cfg = [ProxyConfig load];
    if (!cfg) { printf("sem proxy configurado\n"); return 0; }
    restart_daemon(cfg.localPort);
    NSString *err = nil;
    if (!SysProxyApply(@"127.0.0.1", cfg.localPort, &err)) {
        fprintf(stderr, "erro ao reaplicar no Wi-Fi: %s\n", err.UTF8String);
        return 4;
    }
    printf("ok reaplicado %s://%s:%d via 127.0.0.1:%d\n", cfg.scheme.UTF8String, cfg.host.UTF8String,
           cfg.port, cfg.localPort);
    return 0;
}

static int cmd_clear(void) {
    NSString *err = nil;
    if (!SysProxyClear(&err)) {
        fprintf(stderr, "erro: %s\n", err.UTF8String);
        return 4;
    }
    printf("ok cleared\n");
    return 0;
}

static int cmd_check(int useSystem) {
    ProxyConfig *cfg = [ProxyConfig load];
    int port = cfg ? cfg.localPort : 8899;
    if (!port_open(port)) {
        fprintf(stderr, "erro: proxy local não está escutando em 127.0.0.1:%d\n", port);
        return 3;
    }

    NSDictionary *proxy = @{
        @"HTTPEnable": @1, @"HTTPProxy": @"127.0.0.1", @"HTTPPort": @(port),
        @"HTTPSEnable": @1, @"HTTPSProxy": @"127.0.0.1", @"HTTPSPort": @(port),
    };
    NSURLSessionConfiguration *conf = [NSURLSessionConfiguration ephemeralSessionConfiguration];
    if (!useSystem) conf.connectionProxyDictionary = proxy;
    conf.timeoutIntervalForRequest = 20;
    conf.timeoutIntervalForResource = 25;
    NSURLSession *session = [NSURLSession sessionWithConfiguration:conf];

    dispatch_semaphore_t sem = dispatch_semaphore_create(0);
    __block NSString *body = nil;
    __block NSString *error = nil;
    NSURL *url = [NSURL URLWithString:@"https://api.ipify.org"];
    [[session dataTaskWithURL:url completionHandler:^(NSData *data, NSURLResponse *resp, NSError *e) {
        if (e) error = e.localizedDescription;
        else body = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        dispatch_semaphore_signal(sem);
    }] resume];

    dispatch_semaphore_wait(sem, dispatch_time(DISPATCH_TIME_NOW, 30 * NSEC_PER_SEC));
    [session invalidateAndCancel];

    if (error || body.length == 0) {
        fprintf(stderr, "erro: %s\n", error.UTF8String ?: "sem resposta");
        return 5;
    }
    printf("%s\n", [body stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]].UTF8String);
    return 0;
}

static void usage(void) {
    fprintf(stderr,
            "uso:\n"
            "  novaproxy proxy set <string do proxy>\n"
            "      aceita socks5://, socks4://, http:// ou https:// em qualquer ordem:\n"
            "      host:porta:usuario:senha, usuario:senha@host:porta, host:porta@usuario:senha, host:porta\n"
            "  novaproxy proxy clear\n"
            "  novaproxy proxy reapply     (reaplica a configuracao salva)\n"
            "  novaproxy proxy status\n"
            "  novaproxy proxy check [system]\n"
            "  novaproxy proxyd            (daemon, roda pelo launchd)\n");
}

static int subcomando_set(LinhaDeComando linha) {
    if (linha.argc < 4) { usage(); return 1; }
    return cmd_set([NSString stringWithUTF8String:linha.argv[3]]);
}

static int subcomando_clear(LinhaDeComando linha) { return cmd_clear(); }

static int subcomando_reapply(LinhaDeComando linha) { return cmd_reapply(); }

static int subcomando_status(LinhaDeComando linha) { return cmd_status(); }

static int subcomando_check(LinhaDeComando linha) {
    return cmd_check(linha.argc >= 4 && strcmp(linha.argv[3], "system") == 0);
}

typedef struct {
    const char *nome;
    int (*executar)(LinhaDeComando linha);
} SubcomandoDoProxy;

static const SubcomandoDoProxy kSubcomandos[] = {
    { "set", subcomando_set },
    { "clear", subcomando_clear },
    { "reapply", subcomando_reapply },
    { "status", subcomando_status },
    { "check", subcomando_check },
};

static int executar_subcomando(LinhaDeComando linha) {
    for (size_t i = 0; i < sizeof(kSubcomandos) / sizeof(kSubcomandos[0]); i++) {
        if (strcmp(linha.argv[2], kSubcomandos[i].nome) == 0) return kSubcomandos[i].executar(linha);
    }
    usage();
    return 1;
}

static int cmd_proxyd(void) {
    ProxyConfig *cfg = nil;
    int waits = 0;
    while (!(cfg = [ProxyConfig load])) {
        if (waits++ % 12 == 0) fprintf(stderr, "[novaproxy] aguardando configuração...\n");
        sleep(5);
    }
    return run_forwarder(cfg);
}

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc >= 2 && strcmp(argv[1], "proxyd") == 0) return cmd_proxyd();
        if (argc >= 3 && strcmp(argv[1], "proxy") == 0) return executar_subcomando((LinhaDeComando){ argc, argv });
        usage();
        return 1;
    }
}
