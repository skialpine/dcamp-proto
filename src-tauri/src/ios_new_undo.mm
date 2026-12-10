#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <objc/runtime.h>

@interface DcampNewUndoResponder : UIView
@property(nonatomic, weak) WKWebView *webView;
@property(nonatomic, strong) NSUndoManager *manager;
@end

@implementation DcampNewUndoResponder
- (BOOL)canBecomeFirstResponder { return YES; }
- (NSUndoManager *)undoManager { return self.manager; }
@end

static char responderKey;

extern "C" void dcamp_ios_new_undo(void *platformView, bool enabled) {
    WKWebView *view = (__bridge WKWebView *)platformView;
    DcampNewUndoResponder *responder = objc_getAssociatedObject(view, &responderKey);
    if (!enabled) {
        if (responder.isFirstResponder) [responder resignFirstResponder];
        [responder.manager removeAllActions];
        [responder removeFromSuperview];
        objc_setAssociatedObject(view, &responderKey, nil, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
        return;
    }
    if (responder || !view.window || UIApplication.sharedApplication.applicationState != UIApplicationStateActive) return;

    responder = [[DcampNewUndoResponder alloc] initWithFrame:CGRectZero];
    responder.webView = view;
    responder.accessibilityElementsHidden = YES;
    responder.manager = [NSUndoManager new];
    responder.manager.groupsByEvent = NO;
    [responder.manager beginUndoGrouping];
    [responder.manager registerUndoWithTarget:responder handler:^(DcampNewUndoResponder *target) {
        [target.webView evaluateJavaScript:@"window.dispatchEvent(new Event('dcamp-native-new-undo'))"
                        completionHandler:nil];
    }];
    [responder.manager setActionName:NSLocalizedString(@"Mark Read", nil)];
    [responder.manager endUndoGrouping];
    [view addSubview:responder];
    objc_setAssociatedObject(view, &responderKey, responder, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    [responder becomeFirstResponder];
}
