#import "Controle.h"
#import <errno.h>
#import <sys/stat.h>

static NSString *const kControle = @"/var/tmp/nova-thermal-control.json";
static const off_t kTamanhoMaximo = 512;

NSData *LerControleTermico(NSTimeInterval *idade, int *erro) {
    struct stat arquivo;
    *erro = 0;
    if (stat(kControle.fileSystemRepresentation, &arquivo) != 0) {
        *erro = errno;
        return nil;
    }
    if (arquivo.st_size > kTamanhoMaximo) return nil;
    *idade = [[NSDate date] timeIntervalSince1970] - arquivo.st_mtimespec.tv_sec;
    NSData *conteudo = [NSData dataWithContentsOfFile:kControle];
    if (!conteudo) *erro = EACCES;
    return conteudo;
}
