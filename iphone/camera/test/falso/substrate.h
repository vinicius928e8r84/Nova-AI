#import <Foundation/Foundation.h>
#import <objc/runtime.h>

void MSHookMessageEx(Class classe, SEL seletor, IMP substituto, IMP *original);
static inline void MSHookFunction(void *simbolo, void *substituto, void **original) { if (original) *original = simbolo; }
