export function timeToSeconds(time: string): number {
    return (Number(time.slice(0, 2))*3600)+(Number(time.slice(2, 4))*60)+(Number(time.slice(4, 6)));
}