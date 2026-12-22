// CatMaster CR-0012 測試工具：用 macOS 內建 TTS（AVSpeechSynthesizer）產生 WAV，並記錄每個字詞在音訊中的樣本位置。
// 用法：swift tts_align.swift <語言或 voice identifier> <文字> <out.wav> <out.json>
import AVFoundation
import Foundation

let args = CommandLine.arguments
let voiceArg = args[1], text = args[2], outWav = args[3], outJson = args[4]

final class Rec: NSObject, AVSpeechSynthesizerDelegate {
  var samples: Int = 0
  var sampleRate: Double = 0
  var marks: [[String: Any]] = []
  var file: AVAudioFile?
  var done = false
  func speechSynthesizer(_ s: AVSpeechSynthesizer, willSpeakRangeOfSpeechString r: NSRange, utterance u: AVSpeechUtterance) {
    let ns = u.speechString as NSString
    marks.append(["loc": r.location, "len": r.length, "text": ns.substring(with: r), "sample": samples])
  }
}
let rec = Rec()
let synth = AVSpeechSynthesizer()
synth.delegate = rec
let u = AVSpeechUtterance(string: text)
if let v = AVSpeechSynthesisVoice(identifier: voiceArg) { u.voice = v } else { u.voice = AVSpeechSynthesisVoice(language: voiceArg) }
synth.write(u) { buf in
  guard let pcm = buf as? AVAudioPCMBuffer else { return }
  if pcm.frameLength == 0 { rec.done = true; return }
  if rec.file == nil {
    rec.sampleRate = pcm.format.sampleRate
    rec.file = try! AVAudioFile(forWriting: URL(fileURLWithPath: outWav), settings: pcm.format.settings, commonFormat: pcm.format.commonFormat, interleaved: pcm.format.isInterleaved)
  }
  try! rec.file!.write(from: pcm)
  rec.samples += Int(pcm.frameLength)
}
let deadline = Date().addingTimeInterval(60)
while !rec.done && Date() < deadline { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
rec.file = nil
let out: [String: Any] = ["voice": u.voice?.identifier ?? "", "voiceName": u.voice?.name ?? "", "sampleRate": rec.sampleRate, "totalSamples": rec.samples, "text": text, "marks": rec.marks]
let data = try! JSONSerialization.data(withJSONObject: out, options: [.prettyPrinted])
try! data.write(to: URL(fileURLWithPath: outJson))
print("ok", rec.samples, rec.sampleRate, rec.marks.count)
