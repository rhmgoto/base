const fs=require("fs"),exec=require("child_process").execFileSync;
const dir="backups/stage4h2",out="docs/stage4h2";
const font="fontfile='C\\:/Windows/Fonts/meiryob.ttc'";
const run=(...a)=>exec("ffmpeg",["-loglevel","error","-y",...a],{windowsHide:true});
const titles=["\u4e09\u904a\u9593\u306e\u30b4\u30ed","\u5c4a\u304b\u306a\u3044\u30e9\u30a4\u30ca\u30fc","\u904a\u6483\u624b\u306e\u80cc\u8d70","\u5f37\u8972\u3068\u5f15\u304d\u7d99\u304e"];
const frame=(id,n,k)=>dir+"/"+k+"/"+id+"-"+n+".jpg";
const join=(id,n,title,...args)=>run("-framerate","20","-i",frame(id,n,"A"),"-framerate","20","-i",frame(id,n,"D+"),"-filter_complex",
  "[0:v][1:v]hstack,pad=1280:490:0:60:0x071936,drawbox=x=639:y=0:w=2:h=490:c=white@0.65:t=fill,drawtext="+font+":text='A    H.1     /     "+title+"':fontsize=25:x=23:y=14:fontcolor=white,drawtext="+font+":text='D+    H.2     /     "+title+"':fontsize=25:x=663:y=14:fontcolor=0xffd349",...args);
const ids=[29,86,55,322];
for(const [i,id] of ids.entries()){
  join(id,"%03d",titles[i],"-an","-pix_fmt","yuv420p","-c:v","libx264","-crf","18",dir+"/"+id+".mp4");
  join(id,["024","020","060","017"][i],titles[i],"-frames:v","1","-q:v","2",out+"/"+id+".jpg");
}
fs.writeFileSync(dir+"/list.txt",ids.map(i=>"file '"+i+".mp4'").join("\n"));
run("-f","concat","-safe","0","-i",dir+"/list.txt","-c","copy","-movflags","+faststart",out+"/defense.mp4");
