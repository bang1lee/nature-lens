# Nature Lens iPhone 시험판

기존 `/mobile/` 웹 화면을 SwiftUI `WKWebView`로 감싼 최소 iPhone 셸입니다. 웹 빌드와 Mac/Android Tauri 골격은 그대로 둡니다.

## 실행

프로젝트 루트에서:

```sh
npm ci
npm run native:web:build
bash ios/scripts/copy-web.sh
xcodegen generate --spec ios/project.yml --project ios
xcodebuild -project ios/NatureLens.xcodeproj -scheme NatureLens -destination 'platform=iOS Simulator,name=iPhone 27.2' -derivedDataPath ios/DerivedData build
xcrun simctl install booted ios/DerivedData/Build/Products/Debug-iphonesimulator/NatureLens.app
xcrun simctl launch booted org.newleaf.naturelens.ios
```

웹 파일은 앱 번들에 넣고, 앱 안의 localhost 서버가 `/mobile/`을 엽니다. 기록은 이 앱의 WebView 저장소에만 남습니다. 카메라·위치 권한 문구는 넣어 두었고, 실기기 촬영·오프라인 저장 검증은 아직입니다.
