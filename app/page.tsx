"use client"
import {useEffect} from 'react'
export default function Shell(){
 useEffect(()=>{
  if(document.getElementById('sim-entry'))return
  const script=document.createElement('script')
  script.type='module'
  script.src='/boot.js'
  script.id='sim-entry'
  document.body.appendChild(script)
 },[])
 return <><div id="app"></div><dialog id="sheet" aria-labelledby="modalTitle"></dialog><div id="toast" role="status"></div><noscript>Enable JavaScript to run the simulation.</noscript></>
}
