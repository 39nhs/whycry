#!/bin/bash
# Git Bash에서: bash android/build.sh  ->  왜울어.apk
# 서명 키(android/whycry.jks)가 바뀌면 폰에 깔린 앱 위에 덮어 깔 수 없으니 지우지 말 것. 키는 저장소에 없고, 없으면 새로 만든다.
set -e
export KEY_PASS=${KEY_PASS:-android}
cd "$(dirname "$0")/.."; ROOT=$PWD
SDK=$(cygpath -m "$LOCALAPPDATA/Android/Sdk"); BT=$SDK/build-tools/36.0.0; JAR=$SDK/platforms/android-35/android.jar
JDK=$(cygpath -u "${JAVA_HOME:-C:/Program Files/Java/jdk-23}")/bin
# 한글 경로에서 도구가 멈추지 않게 임시 폴더에서 빌드
B=$(mktemp -d); trap 'cd /; rm -rf "$B"' EXIT
mkdir -p $B/{assets,gen,cls,dex}; cp -r android/{AndroidManifest.xml,res,src} $B/; cp -r www $B/assets/www
[ -f android/whycry.jks ] || "$JDK/keytool" -genkeypair -keystore android/whycry.jks -storepass "$KEY_PASS" -alias whycry -keyalg RSA -keysize 2048 -validity 20000 -dname "CN=whycry" 2>/dev/null
cp android/whycry.jks $B/; cd $B
"$BT/aapt2" compile --dir res -o res.zip
"$BT/aapt2" link -o base.apk -I "$JAR" --manifest AndroidManifest.xml --java gen res.zip --auto-add-overlay
"$JDK/javac" -encoding UTF-8 -nowarn -source 17 -target 17 -classpath "$JAR" -d cls $(find src gen -name '*.java') 2>&1 | grep -v '^warning\|^Note\|^[0-9]* warning' || true
"$JDK/java" -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib "$JAR" --output dex $(find cls -name '*.class')
# aapt2 -A는 윈도우에서 경로를 역슬래시로 넣어 앱이 파일을 못 찾으므로 jar로 넣는다.
"$JDK/jar" uf base.apk -C dex classes.dex assets
"$BT/zipalign" -f -p 4 base.apk al.apk
"$JDK/java" -jar "$BT/lib/apksigner.jar" sign --ks whycry.jks --ks-pass env:KEY_PASS --out out.apk al.apk
"$JDK/java" -jar "$BT/lib/apksigner.jar" verify out.apk
cp out.apk "$ROOT/왜울어.apk"; ls -la "$ROOT/왜울어.apk"
