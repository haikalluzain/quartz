//go:build darwin

package main

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa
#import <Cocoa/Cocoa.h>

@interface QuartzTrafficLightManager : NSObject {
    BOOL _isApplying;
}
@property (nonatomic, assign) NSWindow *window;
@property (nonatomic, assign) CGFloat leftMargin;
@property (nonatomic, assign) CGFloat topMargin;
@property (nonatomic, assign) CGFloat titlebarHeight;

- (void)applyPosition;
@end

@implementation QuartzTrafficLightManager

- (void)applyPosition {
    if (!self.window || _isApplying) return;
    _isApplying = YES;

    void (^block)(void) = ^{
        NSButton *close = [self.window standardWindowButton:NSWindowCloseButton];
        if (close) {
            NSButton *mini = [self.window standardWindowButton:NSWindowMiniaturizeButton];
            NSButton *zoom = [self.window standardWindowButton:NSWindowZoomButton];
            NSView *titleBarView = close.superview;
            NSView *containerView = titleBarView.superview;
            if (containerView) {
                NSRect cFrame = containerView.frame;
                cFrame.size.height = self.titlebarHeight;
                cFrame.origin.y = self.window.frame.size.height - self.titlebarHeight;
                [containerView setFrame:cFrame];
                [titleBarView setFrame:NSMakeRect(0, 0, cFrame.size.width, self.titlebarHeight)];

                CGFloat btnY = self.titlebarHeight - close.frame.size.height - self.topMargin;
                CGFloat space = 8.0;
                CGFloat x = self.leftMargin;

                [close setFrameOrigin:NSMakePoint(x, btnY)];
                x += close.frame.size.width + space;
                [mini setFrameOrigin:NSMakePoint(x, btnY)];
                x += mini.frame.size.width + space;
                [zoom setFrameOrigin:NSMakePoint(x, btnY)];
            }
        }
        self->_isApplying = NO;
    };

    if ([NSThread isMainThread]) {
        block();
    } else {
        dispatch_async(dispatch_get_main_queue(), block);
    }
}

- (void)handleNotification:(NSNotification *)note {
    [self applyPosition];
}

@end

static QuartzTrafficLightManager *g_manager = nil;

void SetupTrafficLights(void* nsWindow, double left, double top, double height) {
    if (!nsWindow) return;
    NSWindow *window = (__bridge NSWindow*)nsWindow;

    if (!g_manager) {
        g_manager = [[QuartzTrafficLightManager alloc] init];
    }
    g_manager.window = window;
    g_manager.leftMargin = (CGFloat)left;
    g_manager.topMargin = (CGFloat)top;
    g_manager.titlebarHeight = (CGFloat)height;

    NSButton *close = [window standardWindowButton:NSWindowCloseButton];
    if (close && close.superview && close.superview.superview) {
        NSView *containerView = close.superview.superview;
        [containerView setPostsFrameChangedNotifications:YES];
        [[NSNotificationCenter defaultCenter] removeObserver:g_manager];
        [[NSNotificationCenter defaultCenter] addObserver:g_manager
                                                 selector:@selector(handleNotification:)
                                                     name:NSWindowDidResizeNotification
                                                   object:window];
        [[NSNotificationCenter defaultCenter] addObserver:g_manager
                                                 selector:@selector(handleNotification:)
                                                     name:NSWindowDidDeminiaturizeNotification
                                                   object:window];
        [[NSNotificationCenter defaultCenter] addObserver:g_manager
                                                 selector:@selector(handleNotification:)
                                                     name:NSViewFrameDidChangeNotification
                                                   object:containerView];
    }

    [g_manager applyPosition];
}
*/
import "C"
import "unsafe"

func setupTrafficLights(ptr unsafe.Pointer, left, top, height float64) {
	if ptr == nil {
		return
	}
	C.SetupTrafficLights(ptr, C.double(left), C.double(top), C.double(height))
}
