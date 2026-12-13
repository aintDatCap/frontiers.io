import { navIcon } from './ui-assets';

const areas = [
    {
        title: 'Command',
        icon: 'map',
        views: [
            ['overview', 'World map'],
            ['briefing', 'National briefing'],
            ['chronicle', 'Chronicle'],
            ['search', 'Search'],
        ],
    },
    {
        title: 'Economy',
        icon: 'economy',
        views: [
            ['resources', 'Resources'],
            ['industry', 'Industry'],
            ['construction', 'Construction'],
        ],
    },
    {
        title: 'Production',
        icon: 'production',
        views: [
            ['production', 'Production lines'],
            ['needs', 'Equipment needs'],
        ],
    },
    {
        title: 'Research',
        icon: 'research',
        views: [
            ['researchPolicy', 'Strategy'],
            ['technology', 'Technologies'],
            ['researchProjects', 'Projects'],
            ['researchDesigns', 'Designs'],
        ],
    },
    {
        title: 'Government',
        icon: 'government',
        views: [
            ['politics', 'Laws'],
            ['government', 'Cabinet'],
            ['decisions', 'Decisions'],
        ],
    },
    {
        title: 'Diplomacy',
        icon: 'diplomacy',
        views: [
            ['diplomacy', 'Foreign relations'],
            ['intelligence', 'Intelligence'],
        ],
    },
    {
        title: 'Military',
        icon: 'military',
        views: [
            ['army', 'Forces'],
            ['recruitment', 'Recruitment'],
            ['theaters', 'Theaters'],
            ['logistics', 'Logistics'],
            ['plans', 'Plans'],
            ['ledger', 'Personnel & statistics'],
        ],
    },
] as const;

export const isMapView = (view: string) => view === 'overview' || view === 'plans';
export function areaFor(view: string) {
    return areas.find((area) => area.views.some(([id]) => id === view)) ?? areas[0];
}
export function viewTitle(view: string): string {
    return areaFor(view).views.find(([id]) => id === view)?.[1] ?? view;
}
export function primaryNav(view: string): string {
    return areas
        .map((area) => {
            const active = area === areaFor(view);
            return (
                '<button data-action="tab" data-value="' +
                area.views[0][0] +
                '" class="' +
                (active ? 'department active' : 'department') +
                '" aria-pressed="' +
                active +
                '">' +
                navIcon(area.icon) +
                '<span>' +
                area.title +
                '</span></button>'
            );
        })
        .join('');
}
export function secondaryNav(view: string): string {
    return areaFor(view)
        .views.map(
            ([id, title]) =>
                '<button data-action="tab" data-value="' +
                id +
                '" class="' +
                (id === view ? 'active' : '') +
                '" aria-pressed="' +
                (id === view) +
                '">' +
                title +
                '</button>',
        )
        .join('');
}
