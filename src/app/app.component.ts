import { Component, computed, OnDestroy, OnInit, signal } from '@angular/core';

type Tone = 'good' | 'warn' | 'sleep';
type Icon = 'sun' | 'moon' | 'sunrise' | 'sunset';

interface City {
  name: string;
  country: string;
  flag: string;
  who: string;
  zone: string;
  home?: boolean;
  outsideName: string;
}

interface Status {
  label: string;
  tone: Tone;
  icon: Icon;
}

interface Parts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

interface CityView {
  city: City;
  main: string;
  seconds: string;
  ampm: string;
  date: string;
  meta: string;
  status: Status;
  hourAngle: number;
  minuteAngle: number;
  secondAngle: number;
}

interface PlannerCell {
  city: City;
  time: string;
  weekday: string;
  status: Status;
}

const CITIES: City[] = [
  {
    name: 'Newcastle',
    country: 'United Kingdom',
    flag: '🇬🇧',
    who: 'Your brother',
    zone: 'Europe/London',
    home: true,
    outsideName: 'you in London',
  },
  {
    name: 'Edmonton',
    country: 'Canada',
    flag: '🇨🇦',
    who: 'Your sister',
    zone: 'America/Edmonton',
    outsideName: 'your sister in Edmonton',
  },
  {
    name: 'Ikirun',
    country: 'Nigeria',
    flag: '🇳🇬',
    who: 'Your Mum & Wife',
    zone: 'Africa/Lagos',
    outsideName: 'Mum & your wife in Osogbo',
  },
];

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnInit, OnDestroy {
  readonly cities = CITIES;
  readonly ticks = Array.from({ length: 12 }, (_, i) => {
    const angle = (i * Math.PI) / 6;
    const major = i % 3 === 0;
    const inner = major ? 45 : 50;
    return {
      x1: 64 + inner * Math.sin(angle),
      y1: 64 - inner * Math.cos(angle),
      x2: 64 + 56 * Math.sin(angle),
      y2: 64 - 56 * Math.cos(angle),
      major,
    };
  });

  readonly now = signal(new Date());
  readonly use24 = signal(false);
  readonly plannerMinutes = signal(this.roundedLondonMinutes(new Date()));
  private timer: ReturnType<typeof setInterval> | undefined;

  readonly cityViews = computed<CityView[]>(() => {
    const now = this.now();
    const use24 = this.use24();
    return this.cities.map((city) => {
      const p = this.parts(now, city.zone);
      const digital = this.digital(p, use24);
      return {
        city,
        main: digital.main,
        seconds: `:${String(p.second).padStart(2, '0')}`,
        ampm: digital.ampm,
        date: new Intl.DateTimeFormat('en-GB', {
          timeZone: city.zone,
          weekday: 'long',
          day: 'numeric',
          month: 'long',
        }).format(now),
        meta: city.home
          ? `${this.tzAbbrev(now, city)} · Home time`
          : `${this.tzAbbrev(now, city)} · ${this.relativeLabel(now, city)}`,
        status: this.statusFor(p.hour),
        hourAngle: (p.hour % 12) * 30 + p.minute * 0.5,
        minuteAngle: p.minute * 6 + p.second * 0.1,
        secondAngle: p.second * 6,
      };
    });
  });

  readonly banner = computed(() => {
    const now = this.now();
    const use24 = this.use24();
    const step = 15 * 60 * 1000;
    if (this.isSociable(now)) {
      let end = new Date(Math.floor(now.getTime() / step) * step);
      while (this.isSociable(end)) end = new Date(end.getTime() + step);
      return {
        active: true,
        text: `Good time to call everyone. It's daytime in all three places until ${this.formatTime(end, 'Europe/London', use24)} London time.`,
      };
    }
    let start = new Date(Math.ceil(now.getTime() / step) * step);
    while (!this.isSociable(start)) start = new Date(start.getTime() + step);
    let end = new Date(start);
    while (this.isSociable(end)) end = new Date(end.getTime() + step);
    const dayDiff = this.dayDifference(now, start, 'Europe/London');
    const when =
      dayDiff === 0
        ? 'today'
        : dayDiff === 1
          ? 'tomorrow'
          : `on ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'long' }).format(start)}`;
    return {
      active: false,
      text: `Next good time to call everyone: ${when}, ${this.formatTime(start, 'Europe/London', use24)}–${this.formatTime(end, 'Europe/London', use24)} London time — that's when it's 8am–10pm for all three of you.`,
    };
  });

  readonly planner = computed(() => {
    const minutes = this.plannerMinutes();
    const use24 = this.use24();
    const londonToday = this.parts(this.now(), 'Europe/London');
    const instant = this.zonedToInstant(
      londonToday.year,
      londonToday.month,
      londonToday.day,
      minutes,
      'Europe/London',
    );
    const londonDate = this.dateKey(instant, 'Europe/London');
    const cells: PlannerCell[] = this.cities.map((city) => {
      const p = this.parts(instant, city.zone);
      const weekday = new Intl.DateTimeFormat('en-GB', {
        timeZone: city.zone,
        weekday: 'long',
      }).format(instant);
      return {
        city,
        time: this.formatTime(instant, city.zone, use24),
        weekday:
          this.dateKey(instant, city.zone) === londonDate
            ? weekday
            : `${weekday} (different day)`,
        status: this.statusFor(p.hour),
      };
    });
    const outside = this.cities
      .filter((city) => {
        const hour = this.hourIn(instant, city.zone);
        return hour < 8 || hour >= 22;
      })
      .map((city) => city.outsideName);
    return {
      output: this.formatMinutes(minutes, use24),
      fill: (minutes / 1425) * 100,
      cells,
      verdict:
        outside.length === 0
          ? "That works for everyone — it's a sociable hour in London, Edmonton and Osogbo."
          : `Careful — at that time it's outside 8am–10pm for ${outside.join(' and ')}.`,
      ok: outside.length === 0,
    };
  });

  ngOnInit(): void {
    this.timer = setInterval(() => this.now.set(new Date()), 1000);
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  setUse24(value: boolean): void {
    this.use24.set(value);
  }

  onPlannerInput(event: Event): void {
    this.plannerMinutes.set(Number((event.target as HTMLInputElement).value));
  }

  useNow(): void {
    const now = new Date();
    this.now.set(now);
    this.plannerMinutes.set(this.roundedLondonMinutes(now));
  }

  private roundedLondonMinutes(date: Date): number {
    const p = this.parts(date, 'Europe/London');
    return (Math.round((p.hour * 60 + p.minute) / 15) * 15) % 1440;
  }

  private parts(date: Date, zone: string): Parts {
    const values: Record<string, string> = {};
    for (const part of new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date)) {
      values[part.type] = part.value;
    }
    return {
      year: Number(values['year']),
      month: Number(values['month']),
      day: Number(values['day']),
      hour: Number(values['hour']) % 24,
      minute: Number(values['minute']),
      second: Number(values['second']),
    };
  }

  private hourIn(date: Date, zone: string): number {
    return this.parts(date, zone).hour;
  }

  private offsetMinutes(date: Date, zone: string): number {
    const p = this.parts(date, zone);
    const asUtc = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second,
    );
    const truncated = Math.floor(date.getTime() / 1000) * 1000;
    return Math.round((asUtc - truncated) / 60000);
  }

  private formatOffset(offset: number): string {
    if (offset === 0) return 'UTC';
    const sign = offset > 0 ? '+' : '−';
    const abs = Math.abs(offset);
    const hours = Math.floor(abs / 60);
    const mins = abs % 60;
    return `UTC${sign}${hours}${mins ? `:${String(mins).padStart(2, '0')}` : ''}`;
  }

  private tzAbbrev(date: Date, city: City): string {
    const offset = this.offsetMinutes(date, city.zone);
    if (city.name === 'London') return offset === 60 ? 'BST (UTC+1)' : 'GMT';
    if (city.name === 'Osogbo') return 'WAT (UTC+1)';
    return this.formatOffset(offset);
  }

  private relativeLabel(date: Date, city: City): string {
    if (city.home) return 'Home time';
    const diff =
      this.offsetMinutes(date, city.zone) -
      this.offsetMinutes(date, 'Europe/London');
    if (diff === 0) return 'Same time as London';
    const abs = Math.abs(diff);
    const hours = Math.floor(abs / 60);
    const mins = abs % 60;
    const pieces: string[] = [];
    if (hours) pieces.push(`${hours} hour${hours === 1 ? '' : 's'}`);
    if (mins) pieces.push(`${mins} mins`);
    return `${pieces.join(' ')} ${diff > 0 ? 'ahead of' : 'behind'} London`;
  }

  private zonedToInstant(
    year: number,
    month: number,
    day: number,
    minutes: number,
    zone: string,
  ): Date {
    const guess = Date.UTC(year, month - 1, day, 0, minutes);
    const firstOffset = this.offsetMinutes(new Date(guess), zone);
    let instant = guess - firstOffset * 60000;
    const secondOffset = this.offsetMinutes(new Date(instant), zone);
    instant = guess - secondOffset * 60000;
    return new Date(instant);
  }

  private isSociable(date: Date): boolean {
    return this.cities.every((city) => {
      const hour = this.hourIn(date, city.zone);
      return hour >= 8 && hour < 22;
    });
  }

  private statusFor(hour: number): Status {
    if (hour >= 7 && hour < 12)
      return { label: 'Morning — likely awake', tone: 'good', icon: 'sun' };
    if (hour >= 12 && hour < 17)
      return { label: 'Afternoon — likely awake', tone: 'good', icon: 'sun' };
    if (hour >= 17 && hour < 22)
      return { label: 'Evening — likely awake', tone: 'good', icon: 'sunset' };
    if (hour >= 22 && hour < 23)
      return {
        label: 'Late evening — winding down',
        tone: 'warn',
        icon: 'moon',
      };
    if (hour >= 5 && hour < 7)
      return {
        label: 'Very early — probably still asleep',
        tone: 'warn',
        icon: 'sunrise',
      };
    return { label: 'Night — likely asleep', tone: 'sleep', icon: 'moon' };
  }

  private digital(p: Parts, use24: boolean): { main: string; ampm: string } {
    const minute = String(p.minute).padStart(2, '0');
    if (use24)
      return { main: `${String(p.hour).padStart(2, '0')}:${minute}`, ampm: '' };
    const hour = p.hour % 12 || 12;
    return { main: `${hour}:${minute}`, ampm: p.hour < 12 ? 'AM' : 'PM' };
  }

  private formatTime(date: Date, zone: string, use24: boolean): string {
    const digital = this.digital(this.parts(date, zone), use24);
    return digital.ampm ? `${digital.main} ${digital.ampm}` : digital.main;
  }

  private formatMinutes(minutes: number, use24: boolean): string {
    const digital = this.digital(
      {
        year: 2000,
        month: 1,
        day: 1,
        hour: Math.floor(minutes / 60),
        minute: minutes % 60,
        second: 0,
      },
      use24,
    );
    return digital.ampm ? `${digital.main} ${digital.ampm}` : digital.main;
  }

  private dateKey(date: Date, zone: string): string {
    const p = this.parts(date, zone);
    return `${p.year}-${p.month}-${p.day}`;
  }

  private dayDifference(from: Date, to: Date, zone: string): number {
    const a = this.parts(from, zone);
    const b = this.parts(to, zone);
    return Math.round(
      (Date.UTC(b.year, b.month - 1, b.day) -
        Date.UTC(a.year, a.month - 1, a.day)) /
        86400000,
    );
  }
}
