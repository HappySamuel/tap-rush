配乐库 / Soundtrack library
=========================================
默认情况下，游戏用浏览器实时合成的原创音乐，不需要任何文件。

想换成自己的配乐：
  1. 把【有使用授权】的音乐文件放进这个文件夹（public/audio/），支持 mp3 / m4a / aac / ogg / wav。
     文件名随意（中文、空格都可以），建议 10MB 以内；文件越小，大屏加载越快。
  2. 上传到 GitHub，在 Render 重新部署。
  3. 打开主持人页 /host → 比赛设置 → “配乐 Soundtrack”，下拉选择文件，点“保存设置”。
     可以点“试听”先听一下。选“内置合成音乐”就换回默认。
  - 选了自带配乐后：比赛时循环播放这首歌；倒数哔声、起跑音、最后 10 秒的上升音和滴答声、终点号角等音效仍然保留。
  - lobby.mp3（可选）：文件名叫 lobby 的文件会在大厅等待时循环播放，它不会出现在配乐下拉框里。
  - 音乐开始于“GO!”那一刻；如果歌比比赛短，会自动循环。

注意：请只使用你拥有版权或已获授权的音乐。
By default the game synthesizes its own original music. To use your own, put licensed audio files
(mp3/m4a/aac/ogg/wav) in this folder, deploy, then choose it in Host page > Soundtrack. A file named lobby.* plays in the lobby.
