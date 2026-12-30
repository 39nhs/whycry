param($out)
Add-Type -AssemblyName System.Speech
$ko='우리 아기 왜 울어 배고파 엄마가 맘마 줄게 조금만 기다려','아이고 졸려요 자장자장 우리 아기 잘도 잔다 착하지 예쁘다','오늘 날씨가 추우니까 옷을 따뜻하게 입고 나가자 알았지','여보 기저귀 좀 가져다줘 물티슈도 같이 부탁해요','까꿍 까꿍 어디 있나 우리 아기 여기 있네 하하','괜찮아 괜찮아 울지 마 엄마 여기 있어 아빠도 금방 올 거야','저녁에 뭐 먹을까 냉장고에 두부랑 계란밖에 없는데','뉴스를 전해 드리겠습니다 내일은 전국에 비가 내리겠습니다','어머 응가했구나 시원하지 이제 깨끗하게 닦자','할머니한테 전화 왔어 여보세요 네 지금 막 깼어요'
$en='Hey sweetie why are you crying mommy is right here with you','The weather tomorrow will be cloudy with some rain in the evening','Can you hand me the bottle please it is on the kitchen table','Oh look at you such a big yawn are you sleepy little one','We need to buy more diapers and wipes before the weekend','Welcome back to the show tonight we have a very special guest','Shh it is okay it is okay go back to sleep now','I will call you later the baby just woke up again'
$s=New-Object System.Speech.Synthesis.SpeechSynthesizer
foreach($v in $s.GetInstalledVoices()){ $n=$v.VoiceInfo.Name; $k=if($n -match 'Heami'){$ko}else{$en}; $s.SelectVoice($n); $i=0; foreach($t in $k){ foreach($r in -2,2){ $i++; $s.Rate=$r; $s.SetOutputToWaveFile((Join-Path $out (($n -split ' ')[1]+"_$i.wav"))); $s.Speak($t) } } }
$s.SetOutputToNull()
