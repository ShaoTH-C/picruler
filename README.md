<div align="center">
  <img src="favicon.svg" width="56" alt="">
  <h1>picruler</h1>
  <p><strong>Photo measurement tool</strong></p>

  <h3><a href="#local-copy">Run locally</a> | <a href="#tools">Tools</a> | <a href="#accuracy">Accuracy</a> | <a href="LICENSE">MIT license</a></h3>
  <p><picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/measure-dark.webp">
    <img src="docs/measure.webp" width="900" alt="Card calibration and a 26 mm bore">
  </picture></p>
</div>

picruler is a web page for measuring parts in a photo. Lay a bank card next to the part, take the picture, choose Rectangle,
click the four corners of the card and draw. Lengths, angles and circles come out at their real size, also when the camera
was tilted. In the recording it leans 43°, and the 200 mm on the ruler read 200.2.

Open, drop or paste a JPG, PNG or WebP. The photo stays in the browser.

## Scale

| Line | Rectangle |
| --- | --- |
| ![200 mm reference line](docs/line.webp) | ![Card corners in a tilted photo](docs/rectangle.webp) |
| One known length, typed like `10.75`, `3 cm` or `2 in`, for photos taken from straight above | Bank card, A4 or letter sheet, or a rectangle of your own size, for photos taken at an angle |

Everything measured has to lie in the plane of the scale. Lens distortion is not corrected.

## Tools

| Key | Tool | |
| --- | --- | --- |
| <kbd>R</kbd> | Scale | line or rectangle |
| <kbd>1</kbd> | Select | drag a point, or move it with the arrow keys, 1 px a step and 0.25 px with <kbd>Shift</kbd> |
| <kbd>2</kbd> | Length | two points |
| <kbd>3</kbd> | Path | any number of points, <kbd>Enter</kbd> ends it |
| <kbd>4</kbd> | Offset | two points on an edge, then the point to measure from it |
| <kbd>5</kbd> | Angle | one side, the corner, the other side |
| <kbd>6</kbd> | Circle | three or more points on the curve, then <kbd>Enter</kbd>, read as radius or diameter |
| <kbd>S</kbd> | Snap | points jump to the nearest edge in the photo, <kbd>Alt</kbd> places one freely |
| <kbd>G</kbd> | Grid | drawn on the measured plane, in perspective |

+ Units from µm to m, inches and feet, a ± on each reading
+ Results copy as a table, the photo saves as a PNG with the dimensions on it
+ Magnifier while a point is placed, pinch to zoom on a touch screen
+ English and Chinese, light and dark

## How it works

The four corners give the perspective of the plane, and everything is measured with that taken out. Circles are fitted there
too, so a hole that looks like an ellipse still reads as its diameter. After the fourth click each side of the card becomes a
line through up to 160 edge points, and the corners move to where the lines meet. The ± is one standard deviation for 0.7 px
of click error in x and y, on the points of the scale too.

## Accuracy

Both sample photos are drawn by the page from exact dimensions. The last column is the tilted one with the perspective left in.

| | drawn | from above, line | at an angle, rectangle | at an angle, line |
| --- | --- | --- | --- | --- |
| width | 120 mm | 120.00 | 119.9 | 102.53 |
| height | 80 mm | 79.96 | 79.9 | 47.59 |
| slope | 120° | 119.9° | 119.9° | 111.8° |
| bore | Ø 26 mm | 26.00 | 25.9 | 19.09 |
| corner | R 8 mm | 8.0 | 8.1 | 9.0 |

With the camera at 0° to 60°, card corners marked up to 5 px off and the points for lengths and circles up to 3 px off, the
largest error was 0.36 mm, on the height.

## Local copy

Open `index.html` directly in a browser. To run the accuracy checks as well, serve the folder with Python 3.

```
git clone https://github.com/ShaoTH-C/picruler
cd picruler
python -m http.server 8000
```

Open http://localhost:8000 for the app or http://localhost:8000/test/verify.html for the checks.
