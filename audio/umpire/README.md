# 審判コールの差し替え

標準では短い合図を使用する。音声を入れる場合は使用権のある録音をこのフォルダーに置き、[stadium-audio.js](../../stadium-audio.js) の `voices` に利用するものだけ登録する。無音部分を短くし、1コールを1ファイルにすると判定との同期を調整しやすい。

| キー | 推奨ファイル | 内容 |
|---|---|---|
| strike | strike.wav | ストライク |
| ball | ball.wav | ボール |
| out | out.wav | アウト |
| safe | safe.wav | セーフ |
| foul | foul.wav | ファウル |
| playball | playball.wav | プレイボール |
| change | change.wav | チェンジ |
| gameset | gameset.wav | ゲームセット |

```js
const voices = { strike: "audio/umpire/strike.wav" };
```

未登録の項目と読み込みに失敗した項目には合図の音を使う。審判音量を0にすると両方とも消える。試聴は演出プレビューの音源欄で行う。
