#!/bin/bash
# Git Bash에서: bash android/build.sh  ->  왜울어.apk
#               bash android/build.sh aab  ->  왜울어.apk와 플레이 스토어용 왜울어.aab (Gradle 캐시에 든 bundletool을 쓴다)
# 서명 키(android/whycry.jks)가 바뀌면 폰에 깔린 앱 위에 덮어 깔 수 없으니 지우지 말 것. 키는 저장소에 없고, 없으면 새로 만든다.
set -e
export KEY_PASS=${KEY_PASS:-android}
cd "$(dirname "$0")/.."; ROOT=$PWD
SDK=$(cygpath -m "$LOCALAPPDATA/Android/Sdk"); BT=$SDK/build-tools/36.0.0; JAR=$SDK/platforms/android-37.0/android.jar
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

[ "$1" = aab ] || exit 0
G=$(cygpath -u "${GRADLE_USER_HOME:-$USERPROFILE/.gradle}")/caches/modules-2/files-2.1
pick() { find "$G/$1" -name "$2" ! -name '*sources*' 2>/dev/null | sort -V | tail -1; }
CP=
while read -r d n; do p=$(pick "$d" "$n"); if [ -n "$p" ]; then CP="$CP;$(cygpath -m "$p")"; fi; done <<'L'
com.android.tools.build/bundletool bundletool-*.jar
com.android.tools.build/aapt2-proto aapt2-proto*.jar
com.google.guava/guava guava-*-jre.jar
com.google.guava/failureaccess failureaccess*.jar
com.google.protobuf/protobuf-java protobuf-java-3*.jar
com.google.protobuf/protobuf-java-util protobuf-java-util-3*.jar
com.google.dagger/dagger dagger-2*.jar
javax.inject/javax.inject javax.inject-1.jar
org.bitbucket.b_c/jose4j jose4j*.jar
org.slf4j/slf4j-api slf4j-api*.jar
com.google.code.gson/gson gson-*.jar
L
bt() { "$JDK/java" -cp "${CP#;}" com.android.tools.build.bundletool.BundleToolMain "$@"; }
"$BT/aapt2" link --proto-format -o proto.apk -I "$JAR" --manifest AndroidManifest.xml res.zip --auto-add-overlay
mkdir -p mod/manifest mod/dex px; (cd px && "$JDK/jar" xf ../proto.apk)
mv px/AndroidManifest.xml mod/manifest/; mv px/resources.pb px/res mod/; cp dex/classes.dex mod/dex/; cp -r assets mod/
"$JDK/jar" cMf base.zip -C mod .
bt build-bundle --modules=base.zip --output=out.aab
bt validate --bundle=out.aab > /dev/null
"$JDK/jarsigner" -keystore whycry.jks -storepass:env KEY_PASS -sigalg SHA256withRSA -digestalg SHA-256 out.aab whycry | grep -i 'signed'
# 올릴 묶음에서 실제로 설치될 파일을 뽑아 본다(가상 휴대폰 확인용)
[ -z "$APKS" ] || bt build-apks --bundle=out.aab --output="$APKS" --overwrite --mode=universal --aapt2="$BT/aapt2.exe" --ks=whycry.jks --ks-pass=pass:"$KEY_PASS" --ks-key-alias=whycry
cp out.aab "$ROOT/왜울어.aab"; ls -la "$ROOT/왜울어.aab"
