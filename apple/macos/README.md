# وجاهة على macOS

تطبيق macOS مستقل بواجهة SwiftUI للرئيسية ودليل الأدوات والتدريب والمشاريع الحديثة. تعرض التفاصيل في WebKit داخل التطبيق. لا ينقل الغلاف رموز المصادقة إلى Swift؛ يقرأ فقط بيانات `window.__nativeData` المنشورة سلفاً من الصفحة. أيقونة Mac مشتقة من أيقونة iOS الموجودة دون تغيير الرسم.

للبناء: `xcodebuild -project apple/macos/WijahaMac.xcodeproj -scheme WijahaMac -destination "generic/platform=macOS" CODE_SIGNING_ALLOWED=NO build`.
