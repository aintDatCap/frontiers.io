import { Sculpt, paint as p } from './shapes';
type XY = [number, number];
type S = [number, number, number, number, number];

const coat = 0x806447;
const mane = 0x504438;
const saddle = 0x6a513e;

function ellipse(s: Sculpt, x: number, y: number, rx: number, ry: number): XY[] {
    return Array.from({ length: s.segments }, (_, i) => {
        const a = (i * Math.PI * 2) / s.segments;
        return [x + rx * Math.cos(a), y + ry * Math.sin(a)];
    });
}

// A standing warhorse and seated rider, built as original stylized lofts.
// The horse is grounded at the sole; the rider's weight sits on the saddle.
export function horse(s: Sculpt) {
    // Broad barrel, chest, withers and rounded hindquarters in one silhouette.
    const torso = [
        [-0.5, 0.07, 0.13, 0.72],
        [-0.42, 0.17, 0.21, 0.69],
        [-0.25, 0.205, 0.225, 0.66],
        [0.02, 0.21, 0.23, 0.655],
        [0.23, 0.185, 0.225, 0.69],
        [0.39, 0.14, 0.195, 0.73],
        [0.48, 0.06, 0.11, 0.76],
    ];
    s.loft(
        torso.map(([z, w, h, y]) => ({ z, points: ellipse(s, 0, y, w, h) })),
        coat,
    );
    // Neck rises continuously from the chest and blends into the jaw/poll.
    s.limb(
        [
            [0, 0.72, 0.3, 0.145, 0.17],
            [0, 0.89, 0.39, 0.128, 0.15],
            [0, 1.035, 0.47, 0.1, 0.112],
            [0, 1.13, 0.53, 0.077, 0.085],
        ],
        coat,
    );
    const head = [
        [0.4, 0.048, 0.074, 1.115],
        [0.49, 0.098, 0.111, 1.125],
        [0.6, 0.086, 0.09, 1.083],
        [0.72, 0.061, 0.062, 1.026],
        [0.8, 0.065, 0.05, 1.013],
        [0.835, 0.036, 0.03, 1.013],
    ];
    s.loft(
        head.map(([z, w, h, y]) => ({ z, points: ellipse(s, 0, y, w, h) })),
        coat,
    );
    for (const side of [-1, 1]) {
        s.limb(
            [
                [side * 0.055, 1.178, 0.5, 0.033, 0.027],
                [side * 0.064, 1.243, 0.495, 0.024, 0.019],
                [side * 0.073, 1.3, 0.506, 0.009, 0.008],
            ],
            coat,
        );
        if (s.detail) {
            s.oval(0.022, 0.02, 0.023, 0x35312d, side * 0.087, 1.135, 0.565);
            s.oval(0.019, 0.021, 0.027, 0x504438, side * 0.058, 1.029, 0.785);
        }
    }
    // A restrained mane along the back of the neck, and a curved tail.
    s.limb(
        [
            [0, 0.848, 0.245, 0.039, 0.046],
            [0, 0.98, 0.328, 0.038, 0.042],
            [0, 1.125, 0.432, 0.033, 0.033],
            [0, 1.192, 0.51, 0.025, 0.022],
        ],
        mane,
    );
    s.limb(
        [
            [0, 0.785, -0.43, 0.067, 0.06],
            [0, 0.66, -0.535, 0.058, 0.052],
            [0.018, 0.47, -0.62, 0.044, 0.045],
            [0.045, 0.27, -0.65, 0.022, 0.025],
        ],
        mane,
    );

    for (const side of [-1, 1]) {
        for (const front of [true, false]) {
            const x = side * 0.145,
                z = front ? 0.31 : -0.31;
            const stance = side * (front ? 0.037 : -0.055);
            const hoofZ = z + stance + (front ? 0.026 : 0.065);
            const upper: S[] = front
                ? [
                      [side * 0.092, 0.74, z - 0.045, 0.088, 0.1],
                      [x, 0.52, z + 0.015, 0.063, 0.068],
                      [x, 0.34, z + 0.022, 0.044, 0.046],
                  ]
                : [
                      [side * 0.102, 0.74, z - 0.012, 0.104, 0.128],
                      [x, 0.54, z + 0.055, 0.072, 0.078],
                      [x, 0.28, z - 0.09 + stance * 0.5, 0.042, 0.047],
                  ];
            s.limb(
                [
                    ...upper,
                    [x, 0.17, hoofZ - 0.028, 0.029, 0.034],
                    [x, 0.075, hoofZ - 0.016, 0.03, 0.035],
                ],
                coat,
            );
            s.vertical(
                [
                    [0, x, hoofZ + 0.006, 0.045, 0.064],
                    [0.025, x, hoofZ + 0.002, 0.047, 0.064],
                    [0.078, x, hoofZ - 0.013, 0.039, 0.047],
                ],
                mane,
            );
        }
    }

    // Saddle blanket conforms to the barrel rather than a slab balancing on it.
    s.loft(
        [-0.27, -0.19, 0.12, 0.2].map((z, i) => {
            const w = i === 0 || i === 3 ? 0.17 : 0.205;
            return {
                z,
                points: [
                    [-w, 0.76],
                    [w, 0.76],
                    [w * 0.9, 0.845],
                    [w * 0.55, 0.906],
                    [-w * 0.55, 0.906],
                    [-w * 0.9, 0.845],
                ] as XY[],
            };
        }),
        0x92836a,
        'body',
        false,
    );
    s.oval(0.31, 0.115, 0.39, saddle, 0, 0.9, -0.025);
    if (s.detail) {
        for (const side of [-1, 1]) {
            s.block(0.12, 0.17, 0.19, saddle, side * 0.164, 0.8, -0.21, 0.024);
            s.tube([side * 0.16, 0.83, -0.09], [side * 0.19, 0.59, 0.005], 0.014, 0.014, mane);
        }
    }
    // Seated hips and jacket have a continuous silhouette above the saddle.
    s.vertical(
        [
            [0.9, 0, -0.025, 0.113, 0.083],
            [0.98, 0, -0.017, 0.118, 0.086],
            [1.085, 0, 0.014, 0.113, 0.078],
            [1.19, 0, 0.046, 0.146, 0.093],
            [1.24, 0, 0.046, 0.116, 0.078],
            [1.27, 0, 0.044, 0.063, 0.05],
        ],
        p.olive,
    );
    s.tube([0, 1.255, 0.045], [0, 1.31, 0.055], 0.045, 0.044, p.skin);
    s.vertical(
        [
            [1.3, 0, 0.077, 0.04, 0.045],
            [1.35, 0, 0.065, 0.062, 0.062],
            [1.4, 0, 0.055, 0.072, 0.07],
            [1.44, 0, 0.055, 0.064, 0.061],
        ],
        p.skin,
    );
    s.vertical(
        [
            [1.422, 0, 0.055, 0.096, 0.1],
            [1.44, 0, 0.055, 0.098, 0.102],
            [1.49, 0, 0.049, 0.078, 0.081],
            [1.53, 0, 0.045, 0.043, 0.046],
        ],
        p.steel,
    );
    if (s.detail) s.oval(0.028, 0.035, 0.03, p.skin, 0, 1.376, 0.117);
    for (const side of [-1, 1]) {
        s.limb(
            [
                [side * 0.071, 0.96, -0.025, 0.075, 0.072],
                [side * 0.185, 0.82, 0.045, 0.066, 0.065],
                [side * 0.221, 0.755, 0.092, 0.052, 0.05],
            ],
            p.olive,
        );
        s.limb(
            [
                [side * 0.22, 0.775, 0.092, 0.05, 0.051],
                [side * 0.232, 0.652, 0.058, 0.041, 0.044],
                [side * 0.238, 0.545, 0.026, 0.038, 0.042],
            ],
            p.rubber,
        );
        s.oval(0.091, 0.079, 0.15, p.rubber, side * 0.238, 0.547, 0.064);
        const handX = side * 0.09,
            handY = 1.065,
            handZ = 0.39;
        s.limb(
            [
                [side * 0.119, 1.215, 0.045, 0.052, 0.057],
                [side * 0.164, 1.075, 0.19, 0.044, 0.045],
                [side * 0.12, 1.061, 0.28, 0.039, 0.038],
                [handX, handY, handZ - 0.026, 0.032, 0.033],
            ],
            p.olive,
        );
        s.oval(0.061, 0.057, 0.064, p.skin, handX, handY, handZ);
        s.tube([handX, handY, handZ], [side * 0.065, 1.03, 0.735], 0.01, 0.008, mane);
    }
    if (s.detail) {
        s.vertical(
            [
                [1.005, 0, -0.012, 0.116, 0.086],
                [1.028, 0, -0.007, 0.115, 0.086],
            ],
            saddle,
        );
        s.tube([-0.069, 1.04, 0.74], [0.069, 1.04, 0.74], 0.013, 0.013, mane);
    }
}
