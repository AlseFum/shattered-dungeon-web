# Canvas 资源来源与差异

固定上游 `57a4e06a4caf162446d1c28caa7983f0493fecf0`，Pixel Dungeon © Oleg Dolya、Shattered Pixel Dungeon © Evan Debenham，GPL-3.0-or-later。本轮只读取已有 public/assets，不复制或重压缩资源。

已实际核对本地上游：

- `Assets.java`：TILES_SEWERS=environment/tiles_sewers.png、WARRIOR=sprites/warrior.png、RAT=sprites/rat.png、GOO=sprites/goo.png。
- `HeroSprite.java:42–43,73–76,168–174`：12×15 帧，按 armor tier 切横条，idle 第一帧 0。本版按已装备护甲的 tier 选择帧带，无甲与未知护甲回落到 tier 0。
- `RatSprite.java:32–37`：16×15，idle frame 0。
- `GooSprite.java:54–59`：20×14，idle 有 2,1,0,0,1，本版静态 frame 0（非动画首帧）。
- `Terrain.java:26–71`：原始整数地形码。SECRET_DOOR 显示墙、SECRET_TRAP 显示地面，不揭露秘密。
- `DungeonTileSheet.java:36–41,52–74,187–215`：每行 16 个 16 世界像素瓦片；xy 为一基坐标。scene.ts 列出确定的平面帧；未登记图块用诊断颜色，不猜裁剪。

本版绘制顺序：黑底→已知地形→visited/mapped 不同阴影→可见物堆标记→可见角色（脚点排序）→血条/蓄力轮廓→选中框。未知地形始终黑色。角色默认脚点居中于格底，超 16px 宽 Goo 按实际宽度延展。

未等价：上游 raised/wall 半格层、water stitching、custom tiles、陷阱/粒子/音频、精灵优先命中、装备 tier、完整物堆图标。Goo 橙色框仅标记自身正在蓄力，不声称攻击范围。未登记敌人用“敌”标记，加载失败显示降级通知。任何静态降级都不影响屏障确认。

永久来源根：https://github.com/00-Evan/shattered-pixel-dungeon/tree/57a4e06a4caf162446d1c28caa7983f0493fecf0/core/src/main/java/com/shatteredpixel/shatteredpixeldungeon
