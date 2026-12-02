#import <Foundation/Foundation.h>
#import <dlfcn.h>
#import <string.h>

static const char *const kBibliotecaDoGancho = "/var/jb/Library/MobileSubstrate/DynamicLibraries/NovaThermal.dylib";

static BOOL PediuOGancho(int quantidade, char **argumentos) {
    return quantidade >= 2 && strcmp(argumentos[1], "--com-gancho") == 0;
}

int main(int argc, char **argv) {
    @autoreleasepool {
        if (PediuOGancho(argc, argv) && !dlopen(kBibliotecaDoGancho, RTLD_NOW)) {
            fprintf(stderr, "não carregou %s: %s\n", kBibliotecaDoGancho, dlerror());
            return 2;
        }
        printf("%ld\n", (long)[NSProcessInfo processInfo].thermalState);
        return 0;
    }
}
