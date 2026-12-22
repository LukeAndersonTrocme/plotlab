# Adjust

**What it does:** prepares the picture before it turns into ink: lighter or darker, more or
less contrast, crisper edges, less grain. Put it before Dither, Cell dither, Stipple,
Threshold, Ink density or Separate CMYK. Colours are kept, and at its starting settings it
changes nothing.

**Analog history:** *To be written with bosny* (darkroom dodging and burning, unsharp
masking with a blurred film negative…).

**What the settings do physically:**
- **Brightness:** makes the whole picture lighter or darker, so less or more ink lands on
  the paper.
- **Contrast:** above 0, darks get darker and lights get lighter; below 0, everything moves
  toward middle grey.

Under **More settings**:
- **Gamma:** moves the middle greys only. Above 1 opens up a dark picture; below 1 gives a
  washed-out one more weight. Black stays black and white stays white.
- **Local contrast:** brings out faint detail, such as texture in a wall or folds in dark
  cloth, without making the picture lighter or darker overall.
- **Sharpen:** makes edges crisper. Dots and lines blur edges, so a picture that looks a
  little too sharp on screen often comes out right on paper.
- **Sharpen radius:** how wide the sharpened edges are, in mm on the paper. Small keeps fine
  detail; large gives bold outlines.
- **Smooth:** takes away film grain and JPEG noise but keeps edges. The number is how wide a
  speck it smooths out, in mm on the paper.

They always work in this order: Smooth, then Brightness, Contrast and Gamma, then Local
contrast, then Sharpen.
